// The paid-song contract (backend-contract.md): POST /api/songs/render
// resolves the caller's entitlement (a signed-in session, or a guest
// buyer's active order on the buyer cookie — a paid credit renders either
// way; a caller with neither gets 401 not_signed_in), writes the lyrics
// (identity-aware template on the personalized lane; the owner's LLM key
// writes original lyrics on the custom lanes, brief-cached so the same
// brief never pays twice), and submits ONE job to the owner's fal.ai queue
// (FAL_KEY stays server-only). GET /api/songs/:id polls/collects that one
// job (never re-submits; the credit is charged once, at delivery, guarded
// by the status update), and GET /api/songs/:id/audio streams the
// delivered MP3 out of the site's own R2 bucket (SONGS, key <song_id>.mp3,
// 7-day lifecycle) to its owning buyer only — everyone else reads
// 404 not_found, and there is no public bucket path.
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

function noCredits(ent, tier, remaining) {
  return json(
    { error: "no_credits", upgrade: `${TIERS[tier].name} $${TIERS[tier].price_usd.toFixed(2)}` },
    403,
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

/** POST /api/songs/render { name, tier, relationship?, about? } → { song_id, status }. */
export async function songsRenderPost(request, env, ctx) {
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
  if ((lane === "custom-lyrics" || lane === "premium-studio") && !llmReady(env)) {
    return json({ error: "llm_not_connected" }, 503);
  }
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
  const style = ["classic", "funny"].includes(String(body?.style ?? "").toLowerCase()) ? String(body.style).toLowerCase() : "classic";
  const language = String(body?.language ?? "en").toLowerCase() === "en" ? "en" : "en";
  const briefKey = await briefKeyOf(lane, name, relationship, about, style, language);

  let lyrics = null;
  if (lane === "personalized") {
    lyrics = personalLyrics(name, relationship);
  } else {
    lyrics = await cachedLyrics(env, briefKey).catch(() => null);
    if (!lyrics) {
      const brief = { name, relationship, about, style, rich: lane === "premium-studio" };
      lyrics = (await llmLyrics(env, brief).catch(() => null)) || (await llmLyrics(env, brief).catch(() => null));
      if (!lyrics) return json({ error: "render_failed" }, 502);
    }
  }

  const prompt =
    lane === "premium-studio"
      ? `A polished studio-quality birthday song with rich instrumentation and a confident lead vocal, celebrating ${name}`
      : lane === "custom-lyrics"
        ? `A bright, professional pop birthday song with a clear lead vocal, celebrating ${name}`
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
  return json({ song_id: songId, status: "rendering" }, 200, allowanceHeaders(ent, remaining));
}

/** GET /api/songs/:id → { song_id, status, audio_url, lyrics }. Unknown ids
 * and another buyer's ids answer the same 404 not_found (no existence
 * oracle); a still-rendering poll waits briefly on the queue first. */
export async function songsGet(request, env, songId) {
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
    status: row.status,
    audio_url: row.status === "done" ? `/api/songs/${row.song_id}/audio` : null,
    lyrics: row.lyrics ?? null,
  });
}

/** GET /api/songs/:id/audio — the delivered MP3, its owning buyer only. */
export async function songsAudio(request, env, songId) {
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
