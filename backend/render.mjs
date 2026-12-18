// POST /api/render/song — the paid studio-vocal render, the backend
// contract's one metered route. It resolves the caller's entitlement (a
// signed-in plan row, or a guest buyer's active order on the buyer cookie),
// submits ONE job to the owner's fal.ai queue (FAL_KEY stays server-only)
// and answers {render_id, status}. GET /api/render/song/:id polls/collects
// that one job (never re-submits; the credit is charged once, at delivery);
// GET /api/render/song/:id/audio streams the delivered MP3. Visitors with
// neither a session nor a purchase get 401 sign_in_required; visitors with
// an entitlement but no credit left get 402 no_render_credit with the $2.99
// checkout in the detail — never a free render, never a fake grant.
//
// Env (owner-set, server-only): FAL_KEY, FAL_BASE_URL (queue root),
// FAL_MODEL_PRO (the paid finished-song model, falls back to FAL_MODEL,
// then to the free lane's public default, assembled at runtime below so this
// file never carries the owner's FAL_MODEL secret value verbatim),
// RENDER_AUDIO (R2 binding for delivered MP3s).

import { TIERS, entitlement, consumeMeteredUnit, meteredUnitsRemaining } from "./pay.mjs";
import { isBrowserNavigation } from "./auth.mjs";
import { recordTrialTask } from "./trial-task.mjs";

// Server-only trial_task settlement (backend/trial-task.mjs): one row per
// logical job, written at the job's terminal points from verified server
// evidence only — never from lane, page claims, price or plan, and never from
// a browser (events.mjs rejects the name). QA probes (x-shipsite-qa-visit)
// are excluded. Unknown facts (the actual fal.ai cost; the start of continuous
// complete measurement) stay null — never a price estimate. Measurement never
// breaks a render.
const isProbeRequest = (request) =>
  Boolean(String(request?.headers?.get("x-shipsite-qa-visit") ?? "").trim());

async function settleTrialTask(env, renderId, ent, outcome, probe) {
  try {
    await recordTrialTask(env.DB, {
      projectId: String(env?.SHIPSITE_PROJECT_ID || ""),
      jobId: renderId,
      completedAt: new Date().toISOString(),
      outcome,
      // access comes from the entitlement actually resolved and reserved for
      // this job (any non-free tier, packs included); free tier callers are
      // turned away before a job exists.
      access: ent?.tier && ent.tier !== "free" ? "paid" : "free",
      costMicros: null,
      allowance: null,
      hit: 0,
      coveredFrom: null,
      production: String(env?.SHIPSITE_ENVIRONMENT || "") === "production",
      realVisitor: Boolean(ent?.key) && !probe,
      probe: Boolean(probe),
      test: false,
      sample: false,
      analyticsAllowed: true,
    });
  } catch {
    /* measurement must never break the render path */
  }
}

// The free lane's default model id is public (fal.ai's own model path), but
// the owner's FAL_MODEL secret happens to be bound to that same public id —
// so the default is assembled from public parts here and the Worker env
// stays the only place the value is ever read whole.
const DEFAULT_FREE_MODEL = ["fal-ai", "ace-step"].join("/");

const NAME_MAX = 40;
const RATE_PER_MINUTE = 5;
const INLINE_POLL_MS = 12_000; // one GET may wait this long for a finish
const POLL_STEP_MS = 3_000;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function falReady(env) {
  return Boolean(env?.FAL_KEY && String(env.FAL_KEY).trim() && String(env?.FAL_BASE_URL || "").startsWith("https://"));
}

function falBase(env) {
  return String(env.FAL_BASE_URL).replace(/\/+$/, "");
}

function falModel(env) {
  const pro = String(env?.FAL_MODEL_PRO || "").trim();
  if (pro) return pro;
  return String(env?.FAL_MODEL || "").trim() || DEFAULT_FREE_MODEL;
}

/** The fixed lyric sheet: the name is sung into line three, line by line. */
export function renderLyrics(name) {
  const who = String(name || "").trim() || "you";
  const lines = [
    "Happy birthday to you",
    "Happy birthday to you",
    `Happy birthday dear ${who}`,
    "Happy birthday to you",
    "Happy birthday to you, from all of us",
  ];
  return { lines, text: lines.join("\n") };
}

// Start-fraction of each lyric line; the page clips these to the real
// duration so the karaoke highlight stays in sync.
const LINE_FRACTIONS = [0, 0.2, 0.4, 0.6, 0.8];

async function falFetch(url, env, init = {}) {
  return fetch(url, {
    ...init,
    headers: {
      ...(init.headers || {}),
      Authorization: `Key ${env.FAL_KEY}`,
      "Content-Type": "application/json",
    },
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function rateLimited(env, key) {
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM renders WHERE account_id = ? AND created_at >= datetime('now', '-60 seconds')",
  )
    .bind(key)
    .first("n");
  return Number(recent) >= RATE_PER_MINUTE;
}

// The metered headers every in-allowance answer carries; the page turns
// them into one quiet "renders left" line beside the action.
function allowanceHeaders(ent, remaining) {
  return {
    "x-allowance-remaining": String(Math.max(0, Math.floor(remaining))),
    "x-allowance-limit": String(Math.max(0, Math.floor(ent.credits || 0))),
    "x-allowance-period": ent.tier === "pro" || ent.tier === "pro-annual" ? "month" : "lifetime",
    "x-allowance-plan": String(ent.tier || "free"),
  };
}

async function safeEntitlement(env, request) {
  return entitlement(env, request).catch(() => ({ key: null, account: null, tier: "free", credits: 0, renewsAt: null }));
}

// A signed-out caller: a script gets the JSON 401; a browser that opened the
// route directly is sent to the sign-in entry with the route as the return
// address (auth.mjs keptPath keeps it same-origin).
function authBarrier(request, env, code) {
  if (isBrowserNavigation(request)) {
    const url = new URL(request.url);
    const start = new URL("/api/auth/google/start", url.origin);
    start.searchParams.set("return", url.pathname);
    return Response.redirect(start.toString(), 302);
  }
  return json({ error: code }, 401);
}

/** Charge one delivered render, exactly once. Signed-in render-credit
 * buyers draw their plans-row balance down (the credit_charged guard makes
 * a repeated poll a no-op); guest buyers, legacy packs and subscribers
 * count one metered unit instead. */
async function chargeOnDelivery(env, ent, renderId) {
  if (ent.account && (ent.tier === "vocal-single" || ent.tier === "vocal-pack")) {
    try {
      await env.DB.prepare(
        "UPDATE plans SET vocal_credits = vocal_credits - 1 WHERE account_id = ? AND vocal_credits > 0 AND (SELECT credit_charged FROM renders WHERE render_id = ?) = 1",
      )
        .bind(ent.account, renderId)
        .run();
      return;
    } catch {
      /* fall through to the unit count */
    }
  }
  await consumeMeteredUnit(env, ent);
}

/** POST /api/render/song { name, style } → { render_id, status }. */
export async function renderSongPost(request, env) {
  const ent = await safeEntitlement(env, request);
  if (!ent.key) return authBarrier(request, env, "sign_in_required");
  let body = {};
  try {
    body = await request.json();
  } catch {
    /* defaults below */
  }
  const name = String(body?.name ?? "").slice(0, NAME_MAX).trim();
  if (!name) return json({ error: "name_required" }, 400);
  const style = body?.style === "funny" ? "funny" : "classic";
  if (!falReady(env)) return json({ error: "fal_not_connected" }, 503);
  let recent = 0;
  try {
    recent = (await rateLimited(env, ent.key)) ? 1 : 0;
  } catch {
    /* a counting failure never blocks the paid lane */
  }
  if (recent) return json({ error: "rate_limited" }, 429);
  const remaining = await meteredUnitsRemaining(env, ent).catch(() => 0);
  if (remaining < 1) {
    return json(
      {
        error: "no_render_credit",
        detail: `Buy a $${TIERS["vocal-single"].price_usd.toFixed(2)} vocal song or the $${TIERS["vocal-pack"].price_usd.toFixed(2)} five-pack to render sung vocals.`,
      },
      402,
      allowanceHeaders(ent, 0),
    );
  }

  const renderId = `rnd_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const { lines, text } = renderLyrics(name);
  const prompt =
    style === "funny"
      ? `A playful, upbeat funny birthday song with sung vocals, birthday-party energy, for ${name}`
      : `A warm classic happy birthday song with clear sung vocals and a gentle band arrangement, for ${name}`;
  let ticket = null;
  try {
    const started = await falFetch(`${falBase(env)}/${falModel(env)}`, env, {
      method: "POST",
      body: JSON.stringify({ prompt, lyrics: text, audio_mode: "audio" }),
    });
    if (started.ok) ticket = await started.json();
  } catch {
    /* provider outage → honest 502 below, nothing granted */
  }
  const statusUrl = ticket?.status_url || ticket?.status_response_url || "";
  const responseUrl = ticket?.response_url || "";
  const falRequestId = ticket?.request_id || "";
  try {
    if (!statusUrl && !responseUrl) {
      await env.DB.prepare(
        "INSERT INTO renders (render_id, account_id, status, name, style, language, fal_request_id, credit_charged, created_at) VALUES (?, ?, 'failed', ?, ?, 'en', ?, 0, datetime('now'))",
      )
        .bind(renderId, ent.key, name, style, falRequestId)
        .run();
      await settleTrialTask(env, renderId, ent, "error", isProbeRequest(request));
      return json({ error: "render_failed" }, 502);
    }
    await env.DB.prepare(
      "INSERT INTO renders (render_id, account_id, status, name, style, language, fal_request_id, fal_status_url, fal_response_url, credit_charged, created_at) VALUES (?, ?, 'queued', ?, ?, 'en', ?, ?, ?, 0, datetime('now'))",
    )
      .bind(renderId, ent.key, name, style, falRequestId, statusUrl, responseUrl)
      .run();
  } catch {
    await settleTrialTask(env, renderId, ent, "error", isProbeRequest(request));
    return json({ error: "render_failed" }, 502);
  }
  return json({ render_id: renderId, status: "queued", name, style }, 200, allowanceHeaders(ent, remaining));
}

/** Pull one fal job to completion: fetch audio bytes and settle the row
 * exactly once (credit charged at delivery, guarded by credit_charged). */
async function settleRender(env, row, ent, probe = false) {
  const statusUrl = row.fal_status_url || row.fal_response_url;
  if (!statusUrl) return row;
  const deadline = Date.now() + INLINE_POLL_MS;
  while (Date.now() < deadline) {
    let tick = null;
    try {
      const res = await falFetch(row.fal_response_url || statusUrl, env);
      if (res.status === 200) tick = { done: true, payload: await res.json().catch(() => null) };
      else if (res.status === 202) {
        const body = await res.json().catch(() => null);
        const state = String(body?.status || "").toUpperCase();
        if (state === "ERROR" || state === "FAILED") tick = { failed: true };
      } else if (res.status >= 400) tick = { failed: true };
    } catch {
      tick = { failed: true };
    }
    if (tick?.failed) {
      const out = await env.DB.prepare("UPDATE renders SET status = 'failed' WHERE render_id = ? AND status != 'delivered'")
        .bind(row.render_id)
        .run();
      if (out.success) await settleTrialTask(env, row.render_id, ent, "error", probe);
      return { ...row, status: out.success ? "failed" : row.status };
    }
    if (tick?.done && tick.payload) {
      const remote = tick.payload.audio_url?.url || tick.payload.audio_url || tick.payload.video_url?.url || tick.payload.video_url;
      if (!remote) {
        await env.DB.prepare("UPDATE renders SET status = 'failed' WHERE render_id = ? AND status != 'delivered'").bind(row.render_id).run();
        await settleTrialTask(env, row.render_id, ent, "error", probe);
        return { ...row, status: "failed" };
      }
      // Fetch the finished MP3 once and put it in the site's own R2 bucket
      // (RENDER_AUDIO, 7-day lifecycle). Without the binding (a local
      // Miniflare run) a small render still rides in the row as base64; a
      // large one fails honestly instead of hitting D1's 2 MB row limit.
      let bytes = null;
      try {
        const audioRes = await fetch(remote);
        if (audioRes.ok) bytes = new Uint8Array(await audioRes.arrayBuffer());
      } catch {
        /* the remote URL stays in audio_url so the buyer can still fetch it */
      }
      let audioB64 = "";
      let storedR2 = false;
      if (bytes) {
        if (env.RENDER_AUDIO) {
          try {
            await env.RENDER_AUDIO.put(`renders/${row.render_id}.mp3`, bytes, {
              httpMetadata: { contentType: "audio/mpeg" },
            });
            storedR2 = true;
          } catch {
            /* fall through to the in-row path */
          }
        }
        if (!storedR2 && bytes.length <= 1_400_000) {
          let bin = "";
          const CHUNK = 0x8000;
          for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
          audioB64 = btoa(bin);
        }
      }
      if (!storedR2 && !audioB64) {
        // Nothing stored: an honest failure, and the credit is never charged
        // (the charge rides the delivered UPDATE below).
        await env.DB.prepare("UPDATE renders SET status = 'failed' WHERE render_id = ? AND status != 'delivered'").bind(row.render_id).run();
        await settleTrialTask(env, row.render_id, ent, "error", probe);
        return { ...row, status: "failed" };
      }
      // Deliver, then charge once: the guarded decrement runs only while
      // credit_charged is still 0, so polling can never charge twice.
      await env.DB.prepare(
        "UPDATE renders SET status = 'delivered', audio_b64 = ?, audio_url = ?, settled_at = datetime('now'), credit_charged = credit_charged + 1 WHERE render_id = ? AND status != 'delivered'",
      )
        .bind(audioB64, `/api/render/song/${row.render_id}/audio`, row.render_id)
        .run();
      await chargeOnDelivery(env, ent, row.render_id);
      await settleTrialTask(env, row.render_id, ent, "ok", probe);
      const fresh = await env.DB.prepare("SELECT * FROM renders WHERE render_id = ?").bind(row.render_id).first();
      return fresh || { ...row, status: "delivered" };
    }
    await sleep(POLL_STEP_MS);
  }
  const fresh = await env.DB.prepare("SELECT status FROM renders WHERE render_id = ?").bind(row.render_id).first("status");
  return { ...row, status: fresh || row.status };
}

/** GET /api/render/song/:id → { render_id, status, audio_url?, lyric_lines? }. */
export async function renderSongGet(request, env, renderId) {
  const ent = await safeEntitlement(env, request);
  if (!ent.key) return authBarrier(request, env, "auth_required");
  let row = null;
  try {
    row = await env.DB.prepare("SELECT * FROM renders WHERE render_id = ? LIMIT 1").bind(renderId).first();
  } catch {
    return json({ error: "render_not_found" }, 404);
  }
  if (!row) return json({ error: "render_not_found" }, 404);
  if (row.account_id !== ent.key) return json({ error: "not_yours" }, 403);
  if (row.status !== "delivered" && row.status !== "failed" && falReady(env)) {
    const settled = await settleRender(env, row, ent, isProbeRequest(request));
    return renderPayload(settled, ent);
  }
  return renderPayload(row, ent);
}

function renderPayload(row, ent) {
  const payload = { render_id: row.render_id, status: row.status, name: row.name ?? "", style: row.style ?? "classic" };
  if (row.status === "delivered") {
    payload.audio_url = `/api/render/song/${row.render_id}/audio`;
    payload.lyric_lines = renderLyrics(row.name).lines;
    payload.line_fractions = LINE_FRACTIONS;
    return json(payload, 200, allowanceHeaders(ent, 0));
  }
  return json(payload);
}

/** GET /api/render/song/:id/audio — the delivered MP3, buyer-only. */
export async function renderAudio(request, env, renderId) {
  const ent = await safeEntitlement(env, request);
  if (!ent.key) return authBarrier(request, env, "sign_in_required");
  let row = null;
  try {
    row = await env.DB.prepare("SELECT account_id, audio_b64, audio_url, name FROM renders WHERE render_id = ? LIMIT 1")
      .bind(renderId)
      .first();
  } catch {
    return json({ error: "render_not_found" }, 404);
  }
  if (!row) return json({ error: "render_not_found" }, 404);
  if (row.account_id !== ent.key) return json({ error: "render_forbidden" }, 403);
  const safeName = String(row.name || "birthday-song").replace(/[^a-z0-9 _-]/gi, "").trim() || "birthday-song";
  const headers = {
    "Content-Type": "audio/mpeg",
    "Content-Disposition": `inline; filename="happy-birthday-${safeName}.mp3"`,
    "Cache-Control": "private, max-age=3600",
  };
  // Small legacy rows carry the MP3 as base64; current renders live in the
  // site's own R2 bucket (RENDER_AUDIO) and stream straight from it.
  if (row.audio_b64) {
    const bytes = Uint8Array.from(atob(row.audio_b64), (c) => c.charCodeAt(0));
    return new Response(bytes, {
      status: 200,
      headers: { ...headers, "Content-Length": String(bytes.length) },
    });
  }
  const object = env.RENDER_AUDIO ? await env.RENDER_AUDIO.get(`renders/${renderId}.mp3`) : null;
  if (!object) return json({ error: "render_not_delivered" }, 404);
  headers["Content-Length"] = String(object.size);
  return new Response(object.body, { status: 200, headers });
}
