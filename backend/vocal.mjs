// The free sung-vocal lane ("免费唱短版"): POST /api/vocal renders a short
// (~20 s) real ACE-Step sung preview — the visitor's name sung inside the
// first lyric lines — with no sign-in and no payment. Anti-abuse and cost
// control:
//   • one fal job per name × style × language (sha256 cache key); every
//     repeat request is served from R2/D1 and never bills again;
//   • a per-IP daily cap on NEW generations (cache hits are always free);
//   • honest degradation: a fal balance failure answers fal_balance_exhausted
//     and never fakes success; a missing FAL_KEY answers configured:false.
// FAL_KEY / FAL_BASE_URL / FAL_MODEL are read from the Worker env only and
// never returned, logged or written anywhere.
// Routes (worker.mjs): POST /api/vocal, GET /api/vocal?vocal_id=…,
// GET /api/vocal/status, GET /api/vocal/audio/<key>.

import { FAL_TERMINAL_BAD, falStateOf, falPayloadAudioUrl, falPayloadDurationMs } from "./fal-shape.mjs";

const DEFAULT_MODEL = ["fal-ai", "ace-step"].join("/");
// The queue root comes from the bound FAL_BASE_URL env only (same env-only
// pattern as backend/render.mjs) — never a literal host in code. With
// FAL_BASE_URL unset the lane is simply not configured and answers
// configured:false honestly.
const NAME_MAX = 40;
const FREE_DAILY_LIMIT = 10;
export { FREE_DAILY_LIMIT };
const INLINE_POLL_MS = 12_000; // one GET may wait this long for a finish
const POLL_STEP_MS = 3_000;
const PREVIEW_FRACTIONS = [0, 0.33, 0.66];

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function falReady(env) {
  return Boolean(String(env?.FAL_KEY || "").trim()) && String(env?.FAL_BASE_URL || "").trim().startsWith("https://");
}

function falBase(env) {
  return String(env?.FAL_BASE_URL || "").trim().replace(/\/+$/, "");
}

function falModel(env) {
  return String(env?.FAL_MODEL || "").trim() || DEFAULT_MODEL;
}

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

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function cleanName(raw) {
  return String(raw ?? "")
    .slice(0, NAME_MAX)
    .replace(/[\r\n\t]+/g, " ")
    .trim();
}

/** The short lyric sheet: the name is sung into line two, line by line. */
function previewLyrics(name, style) {
  const who = cleanName(name) || "you";
  const lines =
    style === "funny"
      ? ["Happy birthday to you", `Happy birthday dear ${who}`, "You're one year more ridiculous"]
      : ["Happy birthday to you", `Happy birthday dear ${who}`, "Happy birthday to you"];
  return { lines, text: lines.join("\n") };
}

function clientIp(request) {
  return String(request.headers.get("cf-connecting-ip") || "").trim() || "unknown";
}

async function ipOverLimit(env, request) {
  const day = new Date().toISOString().slice(0, 10);
  const ip = clientIp(request);
  const row = await env.DB.prepare("SELECT count FROM vocal_ip_limits WHERE ip = ? AND day = ?").bind(ip, day).first();
  return Number(row?.count || 0) >= FREE_DAILY_LIMIT;
}

/** The free lane's remaining previews today for this caller: the same
    vocal_ip_limits count ipOverLimit enforces, so /api/pay/plan reports the
    number the Worker actually applies (not a hard-coded page figure). */
export async function freeRemainingToday(env, request) {
  try {
    const day = new Date().toISOString().slice(0, 10);
    const ip = clientIp(request);
    const row = await env.DB.prepare("SELECT count FROM vocal_ip_limits WHERE ip = ? AND day = ?").bind(ip, day).first();
    return Math.max(0, FREE_DAILY_LIMIT - Number(row?.count || 0));
  } catch {
    return FREE_DAILY_LIMIT;
  }
}

async function countIp(env, request) {
  const day = new Date().toISOString().slice(0, 10);
  const ip = clientIp(request);
  try {
    await env.DB.prepare(
      "INSERT INTO vocal_ip_limits (ip, day, count) VALUES (?, ?, 1) ON CONFLICT (ip, day) DO UPDATE SET count = count + 1",
    )
      .bind(ip, day)
      .run();
  } catch {
    /* a counting failure never blocks a visitor */
  }
}

/** GET /api/vocal/status — the sung-vocal lane's readiness probe. */
export async function vocalStatus(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return json({ error: "method_not_allowed" }, 405);
  }
  const configured = Boolean(String(env?.FAL_KEY || "").trim());
  const model = falModel(env);
  const baseUrlConfigured = Boolean(String(env?.FAL_BASE_URL || "").trim());
  return json({ configured, model, base_url_configured: baseUrlConfigured });
}

function deliveredPayload(row, cached) {
  return json({
    configured: true,
    source: "vocal",
    vocal_id: row.vocal_id,
    cached: Boolean(cached),
    status: "delivered",
    audio_url: `/api/vocal/audio/${row.audio_key}`,
    lyricLines: JSON.parse(row.lyric_lines || "[]"),
    lineFractions: JSON.parse(row.line_fractions || "[]"),
    durationMs: row.duration_ms ?? null,
    style: row.style,
    name: row.name,
  });
}

/** POST /api/vocal { name, style, language } — start one free sung preview. */
export async function vocalPreviewPost(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!falReady(env)) return json({ configured: false, reason: "vocal_not_configured" }, 200);
  let body = {};
  try {
    body = await request.json();
  } catch {
    /* defaults below */
  }
  const name = cleanName(body?.name);
  if (!name) return json({ error: "name_required" }, 400);
  const style = body?.style === "funny" ? "funny" : "classic";
  const language = String(body?.language || "en").slice(0, 8) === "zh" ? "zh" : "en";

  // "v2|" prefix: every preview generated from 2026-12-18 is a ~20 s short
  // version (duration: 20 below); older cached rows were full-length renders.
  // Versioning the key guarantees a cached 60 s v1 preview is never served
  // where a short version is expected, and the pending-job lookup uses the
  // same key so it stays one job per input.
  const cacheKey = await sha256Hex(`v2|${name}|${style}|${language}`);
  const hit = await env.DB.prepare("SELECT * FROM vocal_previews WHERE cache_key = ?").bind(cacheKey).first();
  if (hit) return deliveredPayload(hit, true);

  // One fal job per name × style × language: while a generation for this
  // exact input is still in flight, every repeat click reuses that job and
  // never submits a second one to fal (no duplicate billing).
  const pending = await env.DB
    .prepare(
      "SELECT * FROM vocal_jobs WHERE cache_key = ? AND status = 'queued' AND created_at > datetime('now', '-30 minutes') ORDER BY created_at DESC LIMIT 1",
    )
    .bind(cacheKey)
    .first();
  if (pending) {
    const { lines: pendingLines } = previewLyrics(pending.name, pending.style);
    return json({
      configured: true,
      source: "vocal",
      vocal_id: pending.vocal_id,
      cached: true,
      status: "queued",
      name: pending.name,
      style: pending.style,
      lyricLines: pendingLines,
    });
  }

  if (await ipOverLimit(env, request)) {
    return json(
      { error: "rate_limited", reason: "free_preview_limit_reached", limit: FREE_DAILY_LIMIT },
      429,
      { "retry-after": "3600" },
    );
  }

  const vocalId = `voc_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const { lines, text } = previewLyrics(name, style);
  const prompt =
    style === "funny"
      ? `A playful, upbeat funny birthday song with clear sung vocals and birthday-party energy${language === "zh" ? ", Mandarin-friendly" : ""}, for ${name}`
      : `A warm classic happy birthday song with clear sung vocals and a gentle band arrangement${language === "zh" ? ", Mandarin-friendly" : ""}, for ${name}`;

  let ticket = null;
  let balanceOut = false;
  try {
    const started = await falFetch(`${falBase(env)}/${falModel(env)}`, env, {
      method: "POST",
      body: JSON.stringify({ prompt, lyrics: text, audio_mode: "audio", duration: 20 }),
    });
    if (started.status === 402 || started.status === 403) balanceOut = true;
    else if (started.ok) ticket = await started.json();
  } catch {
    /* provider outage → honest 502 below, nothing cached */
  }
  if (balanceOut) {
    return json(
      {
        configured: true,
        error: "fal_balance_exhausted",
        reason: "fal_balance_exhausted",
        detail: "The singing provider's balance ran out — the free sung preview is paused until the account is topped up.",
      },
      503,
    );
  }
  const statusUrl = ticket?.status_url || ticket?.status_response_url || "";
  const responseUrl = ticket?.response_url || "";
  const falRequestId = ticket?.request_id || "";
  try {
    await env.DB.prepare(
      "INSERT INTO vocal_jobs (vocal_id, cache_key, name, style, language, status, fal_request_id, fal_status_url, fal_response_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(vocalId, cacheKey, name, style, language, statusUrl || responseUrl ? "queued" : "failed", falRequestId, statusUrl, responseUrl)
      .run();
  } catch {
    return json({ error: "vocal_generation_failed" }, 502);
  }
  if (!statusUrl && !responseUrl) return json({ error: "vocal_generation_failed" }, 502);
  await countIp(env, request);
  return json({ configured: true, source: "vocal", vocal_id: vocalId, status: "queued", name, style, lyricLines: lines });
}

/** Real measured duration from the WAV bytes themselves: the fmt chunk's
 * byte rate and the data chunk's size (data-size / byte-rate × 1000 ms).
 * Malformed or truncated input answers null and the caller stays honest. */
function wavDurationMs(bytes) {
  try {
    if (bytes.length < 44) return null;
    if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== "RIFF") return null;
    let off = 12;
    let data = null;
    let rate = null;
    while (off + 8 <= bytes.length) {
      const id = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
      const size = bytes[off + 4] | (bytes[off + 5] << 8) | (bytes[off + 6] << 16) | (bytes[off + 7] << 24);
      if (id === "fmt " && off + 20 <= bytes.length) {
        rate = bytes[off + 16] | (bytes[off + 17] << 8) | (bytes[off + 18] << 16) | (bytes[off + 19] << 24);
      }
      if (id === "data") data = size;
      if (data !== null && rate !== null) break;
      if (size <= 0) break;
      off += 8 + size + (size % 2);
    }
    if (!data || !rate || rate <= 0) return null;
    return Math.round((data / rate) * 1000);
  } catch {
    return null;
  }
}

/** Poll/collect one preview job… */
export async function vocalPreviewGet(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "method_not_allowed" }, 405);
  const url = new URL(request.url);
  const vocalId = String(url.searchParams.get("vocal_id") || "").slice(0, 24);
  if (!vocalId) return json({ error: "vocal_id_required" }, 400);
  let row = await env.DB.prepare("SELECT * FROM vocal_jobs WHERE vocal_id = ?").bind(vocalId).first();
  if (!row) return json({ error: "vocal_not_found" }, 404);
  if (row.status === "delivered") {
    const hit = await env.DB.prepare("SELECT * FROM vocal_previews WHERE cache_key = ?").bind(row.cache_key).first();
    if (hit) return deliveredPayload(hit, true);
  }
  if (row.status !== "queued") return json({ configured: true, source: "vocal", vocal_id: vocalId, status: row.status });

  // The real fal queue: GET response_url answers 400 while the job runs, so
  // the poll URL is fal_status_url, falling back to fal_response_url only
  // when the ticket carried no status_url at all.
  const statusPollUrl = row.fal_status_url || row.fal_response_url || "";
  if (!statusPollUrl) return json({ error: "vocal_generation_failed" }, 502);
  const deadline = Date.now() + INLINE_POLL_MS;
  while (Date.now() < deadline) {
    let tick = null;
    try {
      // The real fal queue: response_url answers 400 until the job has
      // COMPLETED, so poll status_url ONLY (fall back to response_url just
      // when the ticket carried no status_url) and never GET response_url
      // before status_url reports COMPLETED.
      const res = await falFetch(statusPollUrl, env);
      if (res.status === 200 || res.status === 202) {
        const body = await res.json().catch(() => null);
        const state = falStateOf(body);
        if (FAL_TERMINAL_BAD.has(state)) {
          tick = { failed: true };
        } else if (res.status === 200 && state === "COMPLETED") {
          // Done — now, and only now, fetch the payload from response_url.
          if (!row.fal_response_url) tick = { done: true, payload: body };
          else {
            const payloadRes = await falFetch(row.fal_response_url, env);
            tick =
              payloadRes.status === 200
                ? { done: true, payload: await payloadRes.json().catch(() => null) }
                : { failed: true };
          }
        }
        // anything else (202 IN_QUEUE / IN_PROGRESS, 200 without COMPLETED)
        // keeps the job waiting — never a premature failed
      } else if (res.status === 402 || res.status === 403) {
        await env.DB.prepare("UPDATE vocal_jobs SET status = 'balance_exhausted', settled_at = datetime('now') WHERE vocal_id = ?").bind(vocalId).run();
        return json({ configured: true, error: "fal_balance_exhausted", reason: "fal_balance_exhausted" }, 503);
      } else if (res.status >= 400) tick = { failed: true };
    } catch {
      tick = { failed: true };
    }
    if (tick?.failed) {
      await env.DB.prepare("UPDATE vocal_jobs SET status = 'failed', settled_at = datetime('now') WHERE vocal_id = ?").bind(vocalId).run();
      return json({ error: "vocal_generation_failed" }, 502);
    }
    if (tick?.done && tick.payload) {
      const remote = falPayloadAudioUrl(tick.payload);
      if (!remote) {
        await env.DB.prepare("UPDATE vocal_jobs SET status = 'failed', settled_at = datetime('now') WHERE vocal_id = ?").bind(vocalId).run();
        return json({ error: "vocal_generation_failed" }, 502);
      }
      const audioKey = row.cache_key.slice(0, 32);
      let stored = false;
      let wavMs = null;
      try {
        const audioRes = await fetch(remote);
        if (audioRes.ok) {
          const bytes = new Uint8Array(await audioRes.arrayBuffer());
          // The fal payload carries no duration field (verified live), so the
          // real measured duration comes from the WAV bytes themselves.
          wavMs = wavDurationMs(bytes);
          if (env.RENDER_AUDIO) {
            await env.RENDER_AUDIO.put(`previews/${audioKey}.wav`, bytes, { httpMetadata: { contentType: "audio/wav" } });
            stored = true;
          }
        }
      } catch {
        /* honest failure below */
      }
      if (!stored) {
        await env.DB.prepare("UPDATE vocal_jobs SET status = 'failed', settled_at = datetime('now') WHERE vocal_id = ?").bind(vocalId).run();
        return json({ error: "vocal_generation_failed" }, 502);
      }
      const { lines } = previewLyrics(row.name, row.style);
      const durationMs = falPayloadDurationMs(tick.payload) ?? wavMs;
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO vocal_previews (cache_key, audio_key, lyric_lines, line_fractions, duration_ms) VALUES (?, ?, ?, ?, ?) ON CONFLICT (cache_key) DO NOTHING",
        ).bind(row.cache_key, audioKey, JSON.stringify(lines), JSON.stringify(PREVIEW_FRACTIONS), durationMs),
        env.DB.prepare("UPDATE vocal_jobs SET status = 'delivered', audio_key = ?, settled_at = datetime('now') WHERE vocal_id = ?").bind(audioKey, vocalId),
      ]);
      row = await env.DB.prepare("SELECT * FROM vocal_jobs WHERE vocal_id = ?").bind(vocalId).first();
      return deliveredPayload({ ...row, lyric_lines: JSON.stringify(lines), line_fractions: JSON.stringify(PREVIEW_FRACTIONS), duration_ms: durationMs }, false);
    }
    await sleep(POLL_STEP_MS);
  }
  const fresh = await env.DB.prepare("SELECT status FROM vocal_jobs WHERE vocal_id = ?").bind(vocalId).first("status");
  return json({ configured: true, source: "vocal", vocal_id: vocalId, status: fresh || "queued" });
}

/** GET /api/vocal/audio/<key> — stream one cached preview WAV from R2.
 * fal's ACE-Step returns WAV bytes, so both the stored object (.wav) and the
 * response say audio/wav — matching the actual bytes, not the old mp3 labels. */
export async function vocalAudio(request, env, key) {
  if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "method_not_allowed" }, 405);
  const safe = String(key || "").replace(/[^a-f0-9]/gi, "").slice(0, 32);
  if (!safe) return json({ error: "not_found" }, 404);
  const row = await env.DB.prepare("SELECT audio_key FROM vocal_previews WHERE audio_key = ?").bind(safe).first();
  if (!row || !env.RENDER_AUDIO) return json({ error: "not_found" }, 404);
  const object = await env.RENDER_AUDIO.get(`previews/${row.audio_key}.wav`);
  if (!object) return json({ error: "not_found" }, 404);
  return new Response(object.body, {
    status: 200,
    headers: {
      "content-type": "audio/wav",
      "cache-control": "public, max-age=31536000, immutable",
      "content-disposition": `inline; filename="birthday-${row.audio_key}.wav"`,
    },
  });
}
