// /api/auth/* — the site's accounts (Google sign-in). A buyer signs in before
// checkout; the free browser song never asks for an account. Every route
// answers its backend-contract sample even while the owner has not added the
// Google client yet:
//   GET /api/auth/config        -> {"sign_in_ready": false}
//   GET /api/auth/google/start  -> browser 302 back with ?sign_in=google_auth_not_configured
//                                  script 409 {"error":"google_auth_not_configured"}
//   GET /api/auth/google/callback -> error 302 /?sign_in=google_auth_failed (browser)
//                                    or 401 {"error":"google_auth_failed"} (script)
// Sessions live in D1 (`sessions`); the cookie is ss_session (HttpOnly,
// Secure, SameSite=Lax). The oauth `state` carries the return path in an
// HMAC-signed token, so no state store is needed and a forged state fails.

import { keptPath, entitlement, meteredUnitsRemaining } from "./pay.mjs";

const COOKIE = "ss_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";

function json(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

export function googleReady(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export function isBrowserNavigation(request) {
  const accept = request.headers.get("accept") || "";
  const mode = request.headers.get("sec-fetch-mode") || "";
  return mode === "navigate" || accept.includes("text/html");
}

function cookies(request) {
  const out = {};
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function sessionCookie(value, maxAge) {
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

const HINT_COOKIE = "shipsite_session_hint";

// Readable marker so the page's account area knows a session may exist and
// asks /api/auth/me; ss_session itself stays HttpOnly.
function hintCookie(maxAge) {
  return `${HINT_COOKIE}=1; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
}

async function hmacHex(text, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function b64urlEncode(text) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(text) {
  const pad = text.length % 4 ? 4 - (text.length % 4) : 0;
  const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(pad));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

// GET /api/auth/config — {"sign_in_ready": boolean}.
export async function authConfig(request, env) {
  return json({ sign_in_ready: googleReady(env) });
}

// GET /api/auth/google/start — the visitor's sign-in entry.
export async function authStart(request, env) {
  const url = new URL(request.url);
  const origin = url.origin;
  const back = keptPath(url.searchParams.get("from") || url.searchParams.get("return") || url.searchParams.get("returnTo") || "/", origin) || "/";
  if (!googleReady(env)) {
    if (isBrowserNavigation(request)) {
      const target = new URL(back, origin);
      target.searchParams.set("sign_in", "google_auth_not_configured");
      return Response.redirect(target.toString(), 302);
    }
    return json({ error: "google_auth_not_configured" }, 409);
  }
  const ts = Date.now().toString(36);
  const sig = await hmacHex(`${ts}|${back}`, env.GOOGLE_CLIENT_SECRET);
  const state = b64urlEncode(`${ts}.${back}.${sig}`);
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${origin}/api/auth/google/callback`,
    response_type: "code",
    scope: "openid email",
    state,
  });
  return Response.redirect(`${GOOGLE_AUTH}?${params}`, 302);
}

// GET /api/auth/google/callback — exchanges the code, opens the session.
export async function authCallback(request, env) {
  const url = new URL(request.url);
  const browser = isBrowserNavigation(request);
  const failed = (status) => {
    if (browser) {
      const target = new URL("/", url.origin);
      target.searchParams.set("sign_in", "google_auth_failed");
      return Response.redirect(target.toString(), 302);
    }
    return json({ error: "google_auth_failed" }, status);
  };
  if (!googleReady(env) || !env.DB) return failed(browser ? 302 : 409);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return failed(401);
  let back = "/";
  try {
    const [ts, rawBack, sig] = b64urlDecode(state).split(".");
    const expected = await hmacHex(`${ts}|${keptPath(rawBack, url.origin) || "/"}`, env.GOOGLE_CLIENT_SECRET);
    if (sig !== expected) return failed(401);
    if (Date.now() - parseInt(ts, 36) > 10 * 60 * 1000) return failed(401);
    back = keptPath(rawBack, url.origin) || "/";
  } catch {
    return failed(401);
  }
  let tokenAnswer;
  try {
    const res = await fetch(GOOGLE_TOKEN, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${url.origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    tokenAnswer = await res.json();
    if (!res.ok) return failed(401);
  } catch {
    return failed(401);
  }
  let claims;
  try {
    claims = JSON.parse(b64urlDecode(String(tokenAnswer.id_token).split(".")[1]));
  } catch {
    return failed(401);
  }
  if (!claims?.sub || !claims?.email || claims.email_verified === false) return failed(401);
  const sessionId = crypto.randomUUID();
  const expiresAt = Date.now() + SESSION_MAX_AGE * 1000;
  try {
    await env.DB.prepare("DELETE FROM sessions WHERE account_id = ? AND expires_at < ?").bind(String(claims.sub), Date.now()).run();
    await env.DB.prepare("INSERT INTO sessions (session_id, account_id, email, expires_at) VALUES (?, ?, ?, ?)")
      .bind(sessionId, String(claims.sub), String(claims.email), expiresAt)
      .run();
  } catch {
    return failed(500);
  }
  if (browser) {
    const target = new URL(back, url.origin);
    target.searchParams.set("signed_in", "1");
    return new Response(null, { status: 302, headers: { location: target.toString(), "set-cookie": [sessionCookie(sessionId, SESSION_MAX_AGE), hintCookie(SESSION_MAX_AGE)] } });
  }
  return json({ account_id: String(claims.sub), email: String(claims.email) }, 200, { "set-cookie": [sessionCookie(sessionId, SESSION_MAX_AGE), hintCookie(SESSION_MAX_AGE)] });
}

// The caller's session row from the ss_session cookie, or null. Shared with
// the metered routes (renders) and checkout attribution.
export async function sessionAccount(request, env) {
  const sessionId = cookies(request)[COOKIE];
  if (!sessionId || !env.DB) return null;
  try {
    const row = await env.DB.prepare("SELECT session_id, account_id, email, expires_at FROM sessions WHERE session_id = ? AND expires_at > ? LIMIT 1")
      .bind(sessionId, Date.now())
      .first();
    return row ?? null;
  } catch {
    return null;
  }
}

// GET /api/auth/me — the session's who-am-i in the backend contract's exact
// shape: { signedIn, user: { id, email, renders_remaining } }; 401
// { error: "auth_required" } for a visitor without a session. The user's
// renders_remaining is their unused render credits (the sung lane's meter).
export async function authMe(request, env) {
  let session = null;
  try {
    session = await sessionAccount(request, env);
  } catch {
    // A database hiccup must not 500 a status check: signed-out is the honest answer.
    session = null;
  }
  if (!session) {
    // 401 however the caller asks: the account area clears its readable hint
    // cookie on it instead of re-asking on every later page load.
    return json({ error: "auth_required", signed_in: false, email: null }, 401);
  }
  let rendersRemaining = 0;
  let tier = "free";
  try {
    const ent = await entitlement(env, request);
    rendersRemaining = await meteredUnitsRemaining(env, ent);
    tier = ent.tier;
  } catch { /* the session itself still answers */ }
  return json({
    signedIn: true,
    tier,
    user: {
      id: session.account_id,
      email: session.email,
      name: null,
      picture: null,
      renders_remaining: rendersRemaining,
    },
  });
}

// POST /api/auth/logout — ends the session.
export async function authLogout(request, env) {
  const sessionId = cookies(request)[COOKIE];
  if (sessionId && env.DB) {
    try {
      await env.DB.prepare("DELETE FROM sessions WHERE session_id = ?").bind(sessionId).run();
    } catch { /* the cookie is cleared either way */ }
  }
  const clear = [sessionCookie("", 0), hintCookie(0)];
  // A browser navigation (a form post or link, no fetch marker) goes home
  // instead of leaving a raw {"ok":true} page on screen; a fetch keeps JSON.
  if (isBrowserNavigation(request)) {
    return new Response(null, { status: 303, headers: { location: new URL("/", new URL(request.url).origin).toString(), "set-cookie": clear } });
  }
  return json({ ok: true }, 200, { "set-cookie": clear });
}
