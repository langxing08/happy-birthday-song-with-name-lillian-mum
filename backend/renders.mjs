// backend/renders.mjs — the 2026-12-22 backend contract's cloud custom-lyrics
// render channel. POST /api/renders queues the signed-in custom-lyrics
// buyer's own full lyrics on the owner's fal.ai key; GET /api/renders/:id
// reports that render's state (queued | running | done | failed) and its
// audio URL. Metered: 10 renders an hour per account, 3 at a time, and each
// succeeded render spends 1 of the purchase's render credits
// (renders_per_song 3 × custom_songs 1) — a failed render is never charged.
// The free lane never reaches this file: it is the browser's own Web Audio
// render (the tool-spec's free-name-song), so this route is buyer-only.

import { sessionAccount } from "./auth.mjs";
import { TIERS, entitlement, meteredUnitsRemaining, consumeMeteredUnit } from "./pay.mjs";
import { falPayloadAudioUrl } from "./fal-shape.mjs";

const RATE_PER_HOUR = 10;
const MAX_CONCURRENT = 3;
// A render the provider never answers: past this age with no result the row
// reads failed, never an eternal "queued".
const STALE_MS = 5 * 60 * 1000;
// The tool spec's paid styles (the free tool's same two capsules).
const STYLES = new Set(["classic", "funny"]);

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

async function sha256Hex(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function renderId() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return "r_" + [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// The song prompt per contract: the buyer's lyrics carried with the
// recipient's name; the chosen style travels as its own field.
function songPrompt(recipientName, lyrics) {
  return `Birthday song for ${recipientName}.\n${lyrics}`;
}

function falReady(env) {
  return Boolean(
    env?.FAL_KEY && String(env.FAL_KEY).trim() &&
    String(env?.FAL_BASE_URL || "").startsWith("https://") &&
    String(env?.FAL_MODEL || "").trim(),
  );
}

// The provider call, run through waitUntil so the POST answers at once with
// the queued render. The bound endpoint is the sync form: it answers when the
// render is done, and the audio URL is read with fal-shape's helpers (the
// queue shape's source of truth). The credit is spent after success.
async function runRender(env, id, ent, recipientName, lyrics, style) {
  try {
    await env.DB.prepare("UPDATE renders SET status = 'running' WHERE render_id = ?").bind(id).run();
  } catch { /* the GET's stale guard still resolves it */ }
  try {
    const base = String(env.FAL_BASE_URL || "").replace(/\/+$/, "");
    if (!base) throw new Error("fal base url not configured");
    const model = String(env.FAL_MODEL || "").replace(/^\/+/, "");
    const res = await fetch(`${base}/${model}`, {
      method: "POST",
      headers: { authorization: `Key ${env.FAL_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ prompt: songPrompt(recipientName, lyrics), style }),
    });
    if (!res.ok) throw new Error(`fal answered ${res.status}`);
    const payload = await res.json().catch(() => null);
    const audioUrl = falPayloadAudioUrl(payload);
    if (!audioUrl) throw new Error("fal payload carried no audio url");
    await env.DB.prepare("UPDATE renders SET status = 'done', audio_url = ? WHERE render_id = ?")
      .bind(audioUrl, id)
      .run();
    await consumeMeteredUnit(env, ent);
  } catch (err) {
    console.error(`render ${id}: ${err?.message || String(err)}`);
    try {
      await env.DB.prepare("UPDATE renders SET status = 'failed' WHERE render_id = ?").bind(id).run();
    } catch { /* best effort */ }
  }
}

// The caller's allowance, in the contract's 402/403 split: a signed-in
// visitor who never bought anything gets 402 no_render_allowance; a buyer
// whose grant does not include this lane (the legacy personalized credits, a
// retired subscription) gets 403 purchase_required — their grant is kept
// whole, it simply is not this lane. A custom-lyrics buyer whose renders are
// used up gets 402 again.
async function allowance(env, request) {
  const ent = await entitlement(env, request).catch(() => null);
  const notBought = () =>
    json(
      { error: "no_render_allowance", detail: "custom lyrics renders come with the $9.99 Custom Lyrics purchase" },
      402,
    );
  if (!ent || !ent.tier || ent.tier === "free") return { error: notBought() };
  if (ent.tier !== "custom-lyrics") {
    return {
      error: json(
        { error: "purchase_required", detail: "this account's purchase does not include custom lyrics renders" },
        403,
      ),
    };
  }
  const pool = await meteredUnitsRemaining(env, ent).catch(() => 0);
  if (!pool || pool <= 0) {
    return {
      error: json(
        { error: "no_render_allowance", detail: "all renders from your Custom Lyrics purchase are used" },
        402,
      ),
    };
  }
  return { ent, pool };
}

// POST /api/renders — auth required; Idempotency-Key honored (the same key
// from the same account returns the render it created, so a retried POST
// never queues a second song).
export async function renderPost(request, env, ctx) {
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  const session = await sessionAccount(request, env).catch(() => null);
  if (!session) return json({ error: "auth_required" }, 401);
  let body = null;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_request", detail: "a JSON body with lyrics, recipient_name and style" }, 400);
  }
  const lyrics = typeof body?.lyrics === "string" ? body.lyrics.trim() : "";
  const recipientName = typeof body?.recipient_name === "string" ? body.recipient_name.trim() : "";
  const style = typeof body?.style === "string" ? body.style.trim() : "";
  if (!lyrics || lyrics.length > 1200) {
    return json({ error: "invalid_request", detail: "lyrics: 1-1200 characters" }, 400);
  }
  if (!recipientName || recipientName.length > 80) {
    return json({ error: "invalid_request", detail: "recipient_name: 1-80 characters" }, 400);
  }
  if (!STYLES.has(style)) {
    return json({ error: "invalid_request", detail: "style: classic or funny" }, 400);
  }
  const idemKey = (request.headers.get("Idempotency-Key") || "").trim().slice(0, 120);
  if (idemKey) {
    try {
      const prior = await env.DB
        .prepare("SELECT render_id, status, audio_url FROM renders WHERE account_email = ? AND idempotency_key = ? ORDER BY created_at DESC LIMIT 1")
        .bind(session.email, idemKey)
        .first();
      if (prior) return json({ render_id: prior.render_id, status: prior.status, audio_url: prior.audio_url ?? null });
    } catch { /* fall through and queue normally */ }
  }
  if (!falReady(env)) {
    return json({ error: "fal_not_connected", detail: "the cloud vocal render service is not connected yet" }, 503);
  }
  const allowed = await allowance(env, request);
  if (allowed.error) return allowed.error;
  const now = Date.now();
  try {
    const recent = await env.DB
      .prepare("SELECT COUNT(*) AS n FROM renders WHERE account_email = ? AND created_at > ?")
      .bind(session.email, now - 3600 * 1000)
      .first();
    if ((recent?.n ?? 0) >= RATE_PER_HOUR) {
      return json({ error: "rate_limited", detail: `${RATE_PER_HOUR} renders per hour; try again later` }, 429);
    }
    const active = await env.DB
      .prepare("SELECT COUNT(*) AS n FROM renders WHERE account_email = ? AND status IN ('queued','running')")
      .bind(session.email)
      .first();
    if ((active?.n ?? 0) >= MAX_CONCURRENT) {
      return json({ error: "rate_limited", detail: `${MAX_CONCURRENT} renders at a time; wait for one to finish` }, 429);
    }
  } catch (err) {
    return json({ error: "storage_error", detail: err?.message || String(err) }, 500);
  }
  const id = renderId();
  let lyricsHash = "";
  try {
    lyricsHash = await sha256Hex(lyrics);
  } catch { /* the hash is diagnostic, never a gate */ }
  try {
    await env.DB
      .prepare(
        "INSERT INTO renders (render_id, id, account_id, account_email, recipient_name, lyrics_hash, style, provider_job_id, status, audio_url, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'queued', NULL, ?, ?)",
      )
      .bind(id, id, session.account_id, session.email, recipientName, lyricsHash, style, idemKey || null, now)
      .run();
  } catch (err) {
    return json({ error: "storage_error", detail: err?.message || String(err) }, 500);
  }
  ctx.waitUntil(runRender(env, id, allowed.ent, recipientName, lyrics, style));
  return json({ render_id: id, status: "queued", audio_url: null });
}

// GET /api/renders/:id — buyer-only, probe_safe: an unknown id, another
// account's render and a database hiccup each answer JSON, never a page.
export async function renderGet(request, env, id) {
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  const session = await sessionAccount(request, env).catch(() => null);
  if (!session) return json({ error: "auth_required" }, 401);
  let row = null;
  try {
    row = await env.DB
      .prepare("SELECT render_id, account_id, account_email, status, audio_url, created_at FROM renders WHERE render_id = ? OR id = ? LIMIT 1")
      .bind(id, id)
      .first();
  } catch (err) {
    return json({ error: "storage_error", detail: err?.message || String(err) }, 500);
  }
  if (!row || (row.account_id !== session.account_id && row.account_email !== session.email)) {
    return json({ error: "not_found" }, 404);
  }
  if ((row.status === "queued" || row.status === "running") && (row.created_at || 0) < Date.now() - STALE_MS) {
    try {
      await env.DB.prepare("UPDATE renders SET status = 'failed' WHERE render_id = ?").bind(row.render_id).run();
    } catch { /* report the row as it stands */ }
    row.status = "failed";
  }
  return json({ render_id: row.render_id, status: row.status, audio_url: row.audio_url ?? null });
}

// Referenced for the grant shape's documentation; TIERS carries the
// contract's limits the pages read back through /api/pay/plan.
void TIERS;
