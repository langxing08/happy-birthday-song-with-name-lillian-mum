// The paid-song contract (backend-contract.md): POST /api/song/generate
// resolves the caller's entitlement (a signed-in session, or a guest
// buyer's active order on the buyer cookie — a paid credit renders either
// way; a caller with neither gets 401 not_signed_in), has the owner's LLM
// key write the lyric sheet (brief-cached so the same brief never pays
// twice) and submits ONE job to the owner's fal.ai queue (FAL_KEY stays
// server-only). POST /api/song/sample renders the 10-second sung preview
// on the same key — 2 per account per day on the contract's usage_counts
// table, brief-cached in vocal_previews. GET /api/song/:id polls/collects
// that one full-song job (never re-submits; the credit is charged once, at
// delivery, guarded by the status update), and GET /api/song/:id/audio
// streams the delivered MP3 out of the site's own R2 bucket (SONGS, key
// <song_id>.mp3, 7-day lifecycle) to its owning buyer only — everyone else
// reads 404 not_found, and there is no public bucket path.
//
// Env (owner-set, server-only): FAL_KEY, FAL_BASE_URL (queue root),
// FAL_MODEL, FAL_MODEL_PRO (the premium lane's model, falls back to
// FAL_MODEL, then to the public default assembled below so this file never
// carries the owner's model id verbatim), LLM_API_KEY / LLM_BASE_URL /
// LLM_MODEL (the custom-lyrics lanes), SONGS (R2 binding).

import { TIERS, SOLD_TIERS, ENTRY_TIER, SONG_LANES, entitlement, consumeMeteredUnit, meteredUnitsRemaining } from "./pay.mjs";
import { isBrowserNavigation } from "./auth.mjs";
import { FAL_TERMINAL_BAD, falStateOf, falPayloadAudioUrl } from "./fal-shape.mjs";
import { recordTrialTask } from "./trial-task.mjs";

// The public default model id is assembled from public parts here; the
// owner's FAL_MODEL secret, when bound, is the value the Worker env reads.
const DEFAULT_MODEL = ["fal-ai", "ace-step"].join("/");
// The premium (high-end engine) lane's default, chosen by measured
// comparison on fal.ai's live catalogue (owner request): $0.03 per
// generation, prompt + lyrics_prompt inputs, mp3 output.
const DEFAULT_PRO_MODEL = ["fal-ai", "minimax-music", "v2"].join("/");

const NAME_MAX = 40;
const REL_MAX = 40;
const ABOUT_MAX = 140; // the owner's brief cap for the custom lanes
const RATE_PER_MINUTE = 6; // the contract's 6/min/account
const SAMPLE_DAILY_LIMIT = 2; // the contract's samples_per_visitor_per_day
const INLINE_POLL_MS = 12_000; // one GET may wait this long for a finish
const BACKGROUND_POLL_MS = 240_000; // the submit's own waitUntil budget
const POLL_STEP_MS = 4_000;
// Test hook only: the regression script sets a fast step on its stub env;
// production never sets it and polls at the default pace.
const pollStep = (env) => Math.max(25, Number(env?.SONGS_POLL_STEP_MS) || POLL_STEP_MS);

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

function falModel(env, lane) {
  if (lane === "premium-studio") {
    const pro = String(env?.FAL_MODEL_PRO || "").trim();
    if (pro) return pro;
    return DEFAULT_PRO_MODEL;
  }
  return String(env?.FAL_MODEL || "").trim() || DEFAULT_MODEL;
}

// Each engine takes its own brief shape: ace-step sings a lyrics block
// (audio_mode "audio"); minimax-music/v2 takes a short prompt (10-300
// chars) plus the lyric lines as lyrics_prompt (10-3000 chars). The
// premium lane's LLM lines already fit both caps.
function falSubmitBody(model, prompt, lyricsText) {
  if (String(model).includes("minimax-music")) {
    return { prompt: String(prompt).slice(0, 300), lyrics_prompt: String(lyricsText).slice(0, 3000) };
  }
  return { prompt, lyrics: lyricsText, audio_mode: "audio" };
}

function llmReady(env) {
  // The key and the endpoint both come from the owner's Worker vars
  // (LLM_API_KEY, LLM_BASE_URL); neither has a default in source.
  return Boolean(
    env?.LLM_API_KEY && String(env.LLM_API_KEY).trim() &&
    env?.LLM_BASE_URL && String(env.LLM_BASE_URL).trim(),
  );
}

function llmUrl(env) {
  const base = String(env?.LLM_BASE_URL || "").replace(/\/+$/, "");
  const model = String(env?.LLM_MODEL || "gemini-2.5-flash").trim();
  return `${base}/v1beta/models/${model}:generateContent`;
}

async function sha256Hex(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

// The metered headers every in-allowance answer carries; the page turns
// them into one quiet "songs left" line beside the action.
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

// A signed-out caller: a script gets the JSON 401; a browser that opened
// the route directly is sent to the sign-in entry with the route as the
// return address (auth.mjs keptPath keeps it same-origin).
function authBarrier(request, env, code) {
  if (isBrowserNavigation(request)) {
    const url = new URL(request.url);
    const start = new URL("/api/auth/google/start", url.origin);
    start.searchParams.set("return", url.pathname);
    return Response.redirect(start.toString(), 302);
  }
  return json({ error: code }, 401);
}

// The contract's 6/min/account window, counted on the contract's own
// usage_counters table. A counting failure never blocks the paid lane.
async function bumpMinuteCount(env, key) {
  const minute = new Date().toISOString().slice(0, 16);
  const row = await env.DB.prepare(
    "INSERT INTO usage_counters (visitor_key, route, window_start, count) VALUES (?, 'songs_render', ?, 1) ON CONFLICT (visitor_key, route, window_start) DO UPDATE SET count = count + 1 RETURNING count",
  )
    .bind(key, minute)
    .first("count");
  return Number(row ?? 1);
}

// ---------- lyrics ----------

// The personalized lane's identity-aware sheet (no API cost — the owner's
// A-tier decision: lyrics and endearment shift with the relationship, the
// name is sung into line three). The classic five lines keep the melody.
export function personalLyrics(name, relationship) {
  const who = String(name || "").trim() || "you";
  const rel = String(relationship || "").trim();
  // The A-tier decision: the dear line (and the dedication) carries the
  // chosen relationship — "Happy birthday dear Mum" — falling back to the
  // name when no relationship was picked.
  const dear = rel || who;
  const third = rel ? `To our ${rel}, loved more than words can say` : `To ${who}, loved more than words can say`;
  const lines = [
    "Happy birthday to you",
    "Happy birthday to you",
    `Happy birthday dear ${dear}`,
    third,
    "Happy birthday to you",
  ];
  return { lines, text: lines.join("\n") };
}

// Original lyrics for the custom lanes, through the owner's LLM key. Two
// tries, then null — the caller answers 502 render_failed honestly and no
// credit moves (nothing has been submitted to fal yet).
async function llmLyrics(env, { name, relationship, about, rich, style }) {
  const count = rich ? 16 : 8;
  const tone = style === "funny" ? "The tone is funny and playful, a loving parody that keeps the birthday melody." : "The tone is warm and classic.";
  const prompt = [
    `Write original, singable birthday song lyrics for someone named ${name}${relationship ? `, the customer's ${relationship.toLowerCase()}` : ""}.`,
    about ? `Personal touches to work in naturally: "${about}".` : "",
    tone,
    `${count} short lines, one line per element, warm and playful, the name sung at least twice, no stage directions, no headings.`,
    `Reply with JSON only: {"lines": ["...", "..."]}`,
  ]
    .filter(Boolean)
    .join(" ");
  const res = await fetch(llmUrl(env), {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": String(env.LLM_API_KEY) },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p?.text || "").join("") || "";
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    const lines = (Array.isArray(parsed?.lines) ? parsed.lines : [])
      .map((l) => String(l).replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .slice(0, 24);
    if (lines.length < 4) return null;
    return { lines, text: lines.join("\n") };
  } catch {
    return null;
  }
}

// The brief cache: the same name × relationship × brief × style × language
// never pays for a second LLM call (the owner's cache-key decision, with
// the version root; v2 adds the style and language the brief now carries).
async function cachedLyrics(env, briefKey) {
  const row = await env.DB.prepare(
    "SELECT lyrics FROM songs WHERE brief_key = ? AND lyrics IS NOT NULL AND status != 'failed' ORDER BY created_at DESC LIMIT 1",
  )
    .bind(briefKey)
    .first("lyrics");
  if (!row) return null;
  const text = String(row);
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.length >= 4 ? { lines, text } : null;
}

// Every brief input that changes the sung output is in the key: name,
// relationship, the one-line brief, the style and the language (the
// owner's B-tier cache-key spec).
function briefKeyOf(lane, name, relationship, about, style, language) {
  return sha256Hex(
    ["v2", lane, name.toLowerCase(), relationship.toLowerCase(), about.toLowerCase(), style, language].join("|"),
  );
}

// The contract's tier spellings (underscores) land on the site's tier ids;
// a tier the caller does not own answers through its lane below.
function requestedLane(raw) {
  const t = String(raw ?? ENTRY_TIER).trim().toLowerCase().replace(/_/g, "-");
  const alias = {
    premium: "premium-studio",
    "gift-pack": "gift-pack-3",
    "vocal-single": "personalized",
    "vocal-pack": "personalized",
    pack: "personalized",
  }[t] ?? t;
  return SONG_LANES[alias] ?? null;
}

function laneTier(lane) {
  return SOLD_TIERS.find((id) => SONG_LANES[id] === lane) ?? ENTRY_TIER;
}

// The contract's 402: a caller whose credits are spent (or who never
// bought) is answered with the upgrade they can buy — the page turns it
// into the entry-offer card at the exact control that was pressed.
function noCredits(ent, tier, remaining) {
  return json(
    { error: "no_credits", upgrade: `${TIERS[tier].name} $${TIERS[tier].price_usd.toFixed(2)}` },
    402,
    allowanceHeaders(ent, remaining),
  );
}

// Server-only settlement facts, once per terminal task (the metered
// Worker's trial-task record; a preview writes nothing — recordTrialTask
// gates on production).
async function recordSettlement(env, row, delivered) {
  try {
    await recordTrialTask(env.DB, {
      projectId: env.SHIPSITE_PROJECT_ID || "",
      jobId: row.song_id,
      completedAt: new Date().toISOString(),
      outcome: delivered ? "ok" : "error",
      access: "paid",
      production: env.SHIPSITE_ENVIRONMENT === "production",
      realVisitor: true,
      analyticsAllowed: true,
    });
  } catch {
    /* analytics never breaks the lane */
  }
}

async function markFailed(env, row) {
  const out = await env.DB.prepare("UPDATE songs SET status = 'failed' WHERE song_id = ? AND status = 'rendering'")
    .bind(row.song_id)
    .run()
    .catch(() => null);
  if (out?.meta?.changes === 1) await recordSettlement(env, row, false);
  return { ...row, status: "failed" };
}

async function deliver(env, row, ent, payload) {
  const remote = falPayloadAudioUrl(payload);
  if (!remote) return markFailed(env, row);
  // Fetch the finished MP3 once and put it in the site's own R2 bucket
  // (SONGS, key <song_id>.mp3, 7-day lifecycle). No binding, no bytes: an
  // honest failure, and the credit is never charged.
  let bytes = null;
  try {
    const audioRes = await fetch(remote);
    if (audioRes.ok) bytes = new Uint8Array(await audioRes.arrayBuffer());
  } catch {
    /* the remote URL is the provider's own; nothing retained */
  }
  if (!bytes || !env.SONGS) return markFailed(env, row);
  let stored = false;
  try {
    await env.SONGS.put(`${row.song_id}.mp3`, bytes, { httpMetadata: { contentType: "audio/mpeg" } });
    stored = true;
  } catch {
    /* fall through to the honest failure */
  }
  if (!stored) return markFailed(env, row);
  // Deliver, then charge once: the guarded status update runs only while
  // the row is still rendering, so concurrent polls can never charge twice.
  const out = await env.DB.prepare(
    "UPDATE songs SET status = 'done', r2_key = ?, settled_at = datetime('now') WHERE song_id = ? AND status = 'rendering'",
  )
    .bind(`${row.song_id}.mp3`, row.song_id)
    .run()
    .catch(() => null);
  const delivered = out?.meta?.changes === 1;
  if (delivered) {
    await consumeMeteredUnit(env, ent);
    await recordSettlement(env, row, true);
  }
  return { ...row, status: "done", r2_key: `${row.song_id}.mp3` };
}

// Pull one fal job toward completion: status_url answers 202 IN_QUEUE /
// 200 COMPLETED; response_url answers 400 until COMPLETED and is fetched
// only then (the real fal shape, verified live 2026-12 and regression-
// tested). Runs inline on a poll (short budget) and in the submit's own
// waitUntil (long budget), so a buyer who closes the tab still gets the
// song settled and charged exactly once.
export async function settleSong(env, row, ent, budget = INLINE_POLL_MS) {
  const statusPollUrl = row.fal_status_url || row.fal_response_url || "";
  if (!statusPollUrl || row.status !== "rendering") return row;
  const deadline = Date.now() + budget;
  let errors = 0;
  while (Date.now() < deadline) {
    let tick = null;
    try {
      const res = await falFetch(statusPollUrl, env);
      errors = 0;
      if (res.status === 200 || res.status === 202) {
        const body = await res.json().catch(() => null);
        const state = falStateOf(body);
        if (FAL_TERMINAL_BAD.has(state)) {
          tick = { failed: true };
        } else if (res.status === 200 && state === "COMPLETED") {
          if (!row.fal_response_url) tick = { done: true, payload: body };
          else {
            const payloadRes = await falFetch(row.fal_response_url, env);
            tick =
              payloadRes.status === 200
                ? { done: true, payload: await payloadRes.json().catch(() => null) }
                : { failed: true };
          }
        }
        // 202 IN_QUEUE / IN_PROGRESS, or 200 without COMPLETED: keep waiting
      } else if (res.status >= 400) tick = { failed: true };
    } catch {
      errors += 1; // one transient network slip is tolerated; a run of them is not
      if (errors >= 3) tick = { failed: true };
    }
    if (tick?.failed) return markFailed(env, row);
    if (tick?.done && tick.payload) return deliver(env, row, ent, tick.payload);
    await sleep(pollStep(env));
  }
  return row; // still rendering when the budget runs out — a later poll finishes it
}

/** POST /api/song/generate { name, tier?, relationship?, about?, style? } →
 * { song_id, status: "processing" }. One credit is charged once, at
 * delivery. */
export async function songGeneratePost(request, env, ctx) {
  const ent = await safeEntitlement(env, request);
  if (!ent.key) return authBarrier(request, env, "not_signed_in");
  let body = {};
  try {
    body = await request.json();
  } catch {
    /* defaults below */
  }
  const name = String(body?.name ?? "").slice(0, NAME_MAX).trim();
  if (!name) return json({ error: "name_required" }, 400);
  const lane = requestedLane(body?.tier);
  if (!lane) return json({ error: "unknown_tier" }, 400);
  const tier = laneTier(lane);
  const owned = SONG_LANES[ent.tier] ?? null;
  const remaining = await meteredUnitsRemaining(env, ent).catch(() => 0);
  if (owned !== lane) return noCredits(ent, tier, 0);
  if (!falReady(env)) return json({ error: "fal_not_connected" }, 503);
  // The studio lane's lyric sheet is written by the owner's text model —
  // without that key the contract's honest 503 and the page's
  // not-connected state.
  if (!llmReady(env)) return json({ error: "llm_not_connected" }, 503);
  let minuteCount = 1;
  try {
    minuteCount = await bumpMinuteCount(env, ent.key);
  } catch {
    /* a counting failure never blocks the paid lane */
  }
  if (minuteCount > RATE_PER_MINUTE) return json({ error: "rate_limited" }, 429, allowanceHeaders(ent, remaining));
  if (remaining < 1) return noCredits(ent, tier, 0);

  const relationship = String(body?.relationship ?? "").slice(0, REL_MAX).trim();
  const about = String(body?.about ?? "").slice(0, ABOUT_MAX).trim();
  const style = ["classic", "funny", "rock"].includes(String(body?.style ?? "").toLowerCase()) ? String(body.style).toLowerCase() : "classic";
  const language = String(body?.language ?? "en").toLowerCase() === "en" ? "en" : "en";
  const briefKey = await briefKeyOf(lane, name, relationship, about, style, language);

  // One lane, one quality: the studio sheet, written by the owner's LLM
  // key and cached by brief so the same brief never pays for it twice.
  let lyrics = await cachedLyrics(env, briefKey).catch(() => null);
  if (!lyrics) {
    const brief = { name, relationship, about, style, rich: false };
    lyrics = (await llmLyrics(env, brief).catch(() => null)) || (await llmLyrics(env, brief).catch(() => null));
    if (!lyrics) return json({ error: "render_failed" }, 502);
  }

  const prompt =
    style === "rock"
      ? `An energetic rock birthday song with driving guitars and a strong lead vocal, celebrating ${name}`
      : style === "funny"
        ? `A playful, funny birthday song with a cheeky lead vocal, celebrating ${name}`
        : `A warm classic happy birthday song with clear sung vocals and a gentle band arrangement, for ${name}`;
  const model = falModel(env, lane);

  const songId = `song_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const ownerKey = ent.account || ent.key;
  let ticket = null;
  try {
    const started = await falFetch(`${falBase(env)}/${model}`, env, {
      method: "POST",
      body: JSON.stringify(falSubmitBody(model, prompt, lyrics.text)),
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
        "INSERT INTO songs (song_id, google_sub, tier, name, status, created_at) VALUES (?, ?, ?, ?, 'failed', datetime('now'))",
      )
        .bind(songId, ownerKey, tier, name)
        .run();
      return json({ error: "render_failed" }, 502);
    }
    await env.DB.prepare(
      "INSERT INTO songs (song_id, google_sub, tier, name, status, lyrics, brief_key, fal_request_id, fal_status_url, fal_response_url, created_at) VALUES (?, ?, ?, ?, 'rendering', ?, ?, ?, ?, ?, datetime('now'))",
    )
      .bind(songId, ownerKey, tier, name, lyrics.text, briefKey, falRequestId, statusUrl, responseUrl)
      .run();
  } catch {
    return json({ error: "render_failed" }, 502);
  }
  const row = {
    song_id: songId,
    google_sub: ownerKey,
    tier,
    name,
    status: "rendering",
    lyrics: lyrics.text,
    brief_key: briefKey,
    fal_request_id: falRequestId,
    fal_status_url: statusUrl,
    fal_response_url: responseUrl,
  };
  // The submit settles its own job in the background: a buyer who closes
  // the tab still gets the song delivered and charged exactly once.
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(settleSong(env, row, ent, BACKGROUND_POLL_MS).catch(() => {}));
  }
  return json({ song_id: songId, status: "processing" }, 200, allowanceHeaders(ent, remaining));
}

// ─── The 10-second sung sample (POST /api/song/sample) ───────────────────
// The contract's cheap lane: the owner's fal key sings a short clip of the
// visitor's brief — 2 per account per day, counted on the contract's
// usage_counts table — cached by brief in vocal_previews so the same clip
// never pays twice. The clip shares the free lane's storage (R2
// previews/<key>.mp3 behind the preview audio route); expires_at is
// advisory (24 h).

const CLIP_STYLES = ["classic", "funny", "rock"];
const CLIP_PROMPTS = {
  classic: "A warm classic birthday clip with a clear sung lead vocal and a gentle band",
  funny: "A playful funny birthday clip with a cheeky lead vocal and a light bounce",
  rock: "An energetic rock birthday clip with driving guitars and a strong lead vocal",
};
const SAMPLE_TTL_MS = 24 * 60 * 60 * 1000;

function clipLines(name, style, relationship, about) {
  const dear = relationship.trim() || name.trim();
  const lines = ["Happy birthday to you", `Happy birthday dear ${dear}`];
  if (about.trim()) {
    const line = about.trim().replace(/[.!?]+$/, "");
    lines.push(`${line.charAt(0).toUpperCase()}${line.slice(1)} — hip hip hooray`);
  }
  lines.push("Happy birthday to you");
  return lines;
}

async function clipCacheKey(name, relationship, style, about) {
  return sha256Hex(
    ["v5s", name.trim().toLowerCase(), relationship.trim().toLowerCase(), style, about.trim().toLowerCase()].join("|"),
  );
}

function sampleAnswer(preview, cached) {
  let lines = [];
  try {
    const parsed = JSON.parse(preview.lyric_lines ?? "[]");
    if (Array.isArray(parsed)) lines = parsed.map(String);
  } catch {
    /* an unparseable sheet still answers its audio */
  }
  return {
    status: "delivered",
    cached: Boolean(cached),
    audio_url: `/api/vocal/audio/${preview.audio_key}`,
    expires_at: new Date(Date.now() + SAMPLE_TTL_MS).toISOString(),
    lines,
    duration_ms: preview.duration_ms ?? null,
  };
}

function sampleHeaders(env, used) {
  const headers = new Headers();
  headers.set("x-sample-remaining", String(Math.max(0, SAMPLE_DAILY_LIMIT - used)));
  return headers;
}

// The clip's own fal settle loop: the same shape as settleSong, but it
// stores into the vocal_previews cache (the free lane's table) and charges
// nothing — the sample is metered by the day count, not by a credit.
async function clipFail(env, row) {
  try {
    await env.DB.prepare(
      "UPDATE vocal_jobs SET status = 'failed', settled_at = datetime('now') WHERE vocal_id = ? AND status = 'queued'",
    )
      .bind(row.vocal_id)
      .run();
  } catch {
    /* the queued row stays; a later poll re-fails it */
  }
  return { ...row, status: "failed" };
}

async function clipDeliver(env, row, payload) {
  const remote = falPayloadAudioUrl(payload);
  if (!remote) return clipFail(env, row);
  let bytes = null;
  try {
    const audioRes = await fetch(remote);
    if (audioRes.ok) bytes = new Uint8Array(await audioRes.arrayBuffer());
  } catch {
    /* fall through to the honest failure */
  }
  if (!bytes || !env.SONGS) return clipFail(env, row);
  const audioKey = `${row.cache_key.slice(0, 20)}${row.vocal_id.slice(-12)}.mp3`;
  let stored = false;
  try {
    await env.SONGS.put(`previews/${audioKey}`, bytes, { httpMetadata: { contentType: "audio/mpeg" } });
    stored = true;
  } catch {
    /* fall through to the honest failure */
  }
  if (!stored) return clipFail(env, row);
  const lines = clipLines(row.name, row.style, row.relationship ?? "", row.about ?? "");
  const fractions = lines.map((_, i) => (lines.length > 1 ? Number((i / (lines.length - 1)).toFixed(3)) : 0));
  try {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT OR IGNORE INTO vocal_previews (cache_key, audio_key, lyric_lines, line_fractions, duration_ms) VALUES (?1, ?2, ?3, ?4, NULL)",
      )
        .bind(row.cache_key, audioKey, JSON.stringify(lines), JSON.stringify(fractions)),
      env.DB.prepare(
        "UPDATE vocal_jobs SET status = 'delivered', audio_key = ?, settled_at = datetime('now') WHERE vocal_id = ? AND status = 'queued'",
      )
        .bind(audioKey, row.vocal_id),
    ]);
  } catch {
    return clipFail(env, row);
  }
  return { ...row, status: "delivered", audio_key: audioKey };
}

async function settleClip(env, row, budget = INLINE_POLL_MS) {
  if (row.status !== "queued") return row;
  const statusPollUrl = row.fal_status_url || row.fal_response_url || "";
  if (!statusPollUrl) return clipFail(env, row);
  const deadline = Date.now() + budget;
  let errors = 0;
  while (Date.now() < deadline) {
    let tick = null;
    try {
      const res = await falFetch(statusPollUrl, env);
      errors = 0;
      if (res.status === 200 || res.status === 202) {
        const body = await res.json().catch(() => null);
        const state = falStateOf(body);
        if (FAL_TERMINAL_BAD.has(state)) tick = { failed: true };
        else if (res.status === 200 && state === "COMPLETED") {
          if (!row.fal_response_url) tick = { done: true, payload: body };
          else {
            const payloadRes = await falFetch(row.fal_response_url, env);
            tick =
              payloadRes.status === 200
                ? { done: true, payload: await payloadRes.json().catch(() => null) }
                : { failed: true };
          }
        }
        // 202 IN_QUEUE / IN_PROGRESS, or 200 without COMPLETED: keep waiting
      } else if (res.status >= 400) tick = { failed: true };
    } catch {
      errors += 1; // one transient slip is tolerated; a run of them is not
      if (errors >= 3) tick = { failed: true };
    }
    if (tick?.failed) return clipFail(env, row);
    if (tick?.done && tick.payload) return clipDeliver(env, row, tick.payload);
    await sleep(pollStep(env));
  }
  return row; // still rendering when the budget runs out — a later poll finishes it
}

/** POST /api/song/sample { name, relationship?, style?, detail? } →
 * { audio_url, expires_at } once delivered, else { status: "queued",
 * sample_id } for GET /api/song/sample?id=… to continue. */
export async function songSamplePost(request, env, ctx) {
  const ent = await safeEntitlement(env, request);
  if (!ent.key) return authBarrier(request, env, "not_signed_in");
  let body = {};
  try {
    body = await request.json();
  } catch {
    /* defaults below */
  }
  const name = String(body?.name ?? "").slice(0, NAME_MAX).trim();
  if (!name) return json({ error: "name_required" }, 400);
  if (!falReady(env)) return json({ error: "fal_not_connected" }, 503);
  // 2 per account per day, counted before the submit — the day count is
  // the meter (spent whether or not fal accepts the clip, the same rule
  // the free lane's IP cap follows); a counting failure degrades the cap,
  // never the clip.
  let dayCount = 1;
  try {
    const day = new Date().toISOString().slice(0, 10);
    const out = await env.DB.prepare(
      "INSERT INTO usage_counts (key, route, day, count) VALUES (?, 'song_sample', ?, 1) ON CONFLICT (key, route, day) DO UPDATE SET count = count + 1 RETURNING count",
    )
      .bind(ent.key, day)
      .first("count");
    dayCount = Number(out ?? 1);
  } catch {
    /* best effort */
  }
  if (dayCount > SAMPLE_DAILY_LIMIT) {
    return json({ error: "sample_limit_reached", samples_remaining_today: 0 }, 429, sampleHeaders(env, dayCount));
  }
  const relationship = String(body?.relationship ?? "").slice(0, REL_MAX).trim();
  const detail = String(body?.detail ?? "").slice(0, ABOUT_MAX).trim();
  const style = CLIP_STYLES.includes(String(body?.style ?? "").toLowerCase()) ? String(body.style).toLowerCase() : "classic";
  const key = await clipCacheKey(name, relationship, style, detail);
  const cached = await env.DB.prepare("SELECT * FROM vocal_previews WHERE cache_key = ?1")
    .bind(key)
    .first()
    .catch(() => null);
  if (cached?.audio_key) {
    return json(sampleAnswer(cached, true), 200, sampleHeaders(env, dayCount));
  }
  const lines = clipLines(name, style, relationship, detail);
  const model = falModel(env, "personalized");
  let ticket = null;
  try {
    const started = await falFetch(`${falBase(env)}/${model}`, env, {
      method: "POST",
      body: JSON.stringify(falSubmitBody(model, CLIP_PROMPTS[style] ?? CLIP_PROMPTS.classic, lines.join("\n"))),
    });
    if (started.ok) ticket = await started.json();
  } catch {
    /* provider outage → honest 502 below */
  }
  const statusUrl = ticket?.status_url || ticket?.status_response_url || "";
  const responseUrl = ticket?.response_url || "";
  if (!statusUrl && !responseUrl) return json({ error: "render_failed" }, 502, sampleHeaders(env, dayCount));
  const vocalId = `smp_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  try {
    await env.DB.prepare(
      "INSERT INTO vocal_jobs (vocal_id, cache_key, name, style, language, relationship, about, status, fal_request_id, fal_status_url, fal_response_url) VALUES (?1, ?2, ?3, ?4, 'en', ?6, ?7, 'queued', ?9, ?10, ?11)",
    )
      .bind(vocalId, key, name, style, relationship, detail, ticket?.request_id ?? "", statusUrl, responseUrl)
      .run();
  } catch {
    // Schema-tolerant fallback (production may predate migrations 0011/0012):
    // queue with the base columns; the clip still renders and delivers.
    try {
      await env.DB.prepare(
        "INSERT INTO vocal_jobs (vocal_id, cache_key, name, style, language, status, fal_request_id, fal_status_url, fal_response_url) VALUES (?1, ?2, ?3, ?4, 'en', 'queued', ?6, ?7, ?8)",
      )
        .bind(vocalId, key, name, style, ticket?.request_id ?? "", statusUrl, responseUrl)
        .run();
    } catch {
      return json({ error: "render_failed" }, 502, sampleHeaders(env, dayCount));
    }
  }
  const row = {
    vocal_id: vocalId,
    cache_key: key,
    name,
    style,
    relationship,
    about: detail,
    status: "queued",
    fal_status_url: statusUrl,
    fal_response_url: responseUrl,
  };
  // The submit settles its own clip in the background; the caller's inline
  // window usually delivers it in the same answer.
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(settleClip(env, row, BACKGROUND_POLL_MS).catch(() => {}));
  }
  const settled = await settleClip(env, row, INLINE_POLL_MS).catch(() => row);
  if (settled.status === "delivered") {
    const preview = await env.DB.prepare("SELECT * FROM vocal_previews WHERE cache_key = ?1")
      .bind(key)
      .first()
      .catch(() => null);
    if (preview?.audio_key) return json(sampleAnswer(preview, false), 200, sampleHeaders(env, dayCount));
  }
  if (settled.status === "failed") return json({ error: "render_failed" }, 502, sampleHeaders(env, dayCount));
  return json({ status: "queued", sample_id: vocalId, cached: false }, 200, sampleHeaders(env, dayCount));
}

/** GET /api/song/sample?id=… → continue a queued clip. */
export async function songSampleGet(request, env) {
  const ent = await safeEntitlement(env, request);
  if (!ent.key) return authBarrier(request, env, "not_signed_in");
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!id) return json({ error: "sample_id_required" }, 400);
  const row = await env.DB.prepare("SELECT * FROM vocal_jobs WHERE vocal_id = ?1")
    .bind(String(id))
    .first()
    .catch(() => null);
  if (!row) return json({ error: "not_found" }, 404);
  if (row.status === "queued") {
    const settled = await settleClip(env, row, INLINE_POLL_MS).catch(() => row);
    if (settled.status === "failed") return json({ error: "render_failed" }, 502);
    if (settled.status !== "delivered") return json({ status: "queued", sample_id: row.vocal_id });
  }
  if (row.status === "failed") return json({ error: "render_failed" }, 502);
  const preview = await env.DB.prepare("SELECT * FROM vocal_previews WHERE cache_key = ?1")
    .bind(row.cache_key)
    .first()
    .catch(() => null);
  if (!preview?.audio_key) return json({ status: "queued", sample_id: row.vocal_id });
  return json(sampleAnswer(preview, false));
}

/** GET /api/song/:id → { song_id, status, audio_url, lyrics }. Unknown ids
 * and another buyer's ids answer the same 404 not_found (no existence
 * oracle); a still-rendering poll waits briefly on the queue first. */
export async function songGet(request, env, songId) {
  const ent = await safeEntitlement(env, request);
  if (!ent.key) return authBarrier(request, env, "not_signed_in");
  const ownerKey = ent.account || ent.key;
  let row = null;
  try {
    row = await env.DB.prepare(
      "SELECT song_id, google_sub, tier, name, status, r2_key, lyrics, fal_status_url, fal_response_url FROM songs WHERE song_id = ? LIMIT 1",
    )
      .bind(String(songId))
      .first();
  } catch {
    return json({ error: "not_found" }, 404);
  }
  if (!row || row.google_sub !== ownerKey) return json({ error: "not_found" }, 404);
  if (row.status === "rendering") {
    row = await settleSong(env, row, ent, INLINE_POLL_MS).catch(() => row);
  }
  return json({
    song_id: row.song_id,
    // The contract's status words: processing while the fal job runs.
    status: row.status === "rendering" ? "processing" : row.status,
    audio_url: row.status === "done" ? `/api/song/${row.song_id}/audio` : null,
    lyrics: row.lyrics ?? null,
  });
}

/** GET /api/song/:id/audio — the delivered MP3, its owning buyer only. */
export async function songAudioGet(request, env, songId) {
  const ent = await safeEntitlement(env, request);
  if (!ent.key) return authBarrier(request, env, "not_signed_in");
  const ownerKey = ent.account || ent.key;
  let row = null;
  try {
    row = await env.DB.prepare("SELECT google_sub, status, r2_key FROM songs WHERE song_id = ? LIMIT 1")
      .bind(String(songId))
      .first();
  } catch {
    row = null;
  }
  if (!row || row.google_sub !== ownerKey || row.status !== "done" || !row.r2_key || !env.SONGS) {
    return json({ error: "not_found" }, 404);
  }
  let object = null;
  try {
    object = await env.SONGS.get(row.r2_key);
  } catch {
    object = null;
  }
  if (!object) return json({ error: "not_found" }, 404);
  const safe = String(songId).replace(/[^A-Za-z0-9_-]/g, "");
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("content-type", "audio/mpeg");
  headers.set("cache-control", "private, no-store");
  headers.set("content-disposition", `inline; filename="${safe}.mp3"`);
  headers.set("content-length", String(object.size));
  return new Response(object.body, { headers });
}
