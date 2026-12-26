// Free sung preview lane (the home tool's free result): one real fal.ai
// ACE-Step render per name × relationship × style × language, exactly 20 s,
// the name (or the chosen relationship at the dear line) sung in it. Cached
// and re-served free (cache key v3|name|relationship|style|language), with
// a per-IP daily cap for abuse. The visitor sends the name and the style,
// plus an optional relationship (Tier A identity); the short sung file comes
// back and is stored in this site's own
// R2 (RENDER_AUDIO binding, falling back to the SONGS bucket).
//
// Polling follows the real fal queue shape verified live 2026-12 (owner
// request orq_rslmdsc13e): only status_url is polled (202 IN_QUEUE keeps
// waiting; ERROR or ≥400 except 402/403 fails; COMPLETED → 200), and the
// response_url is fetched exactly once after COMPLETED, with the audio at
// payload.audio?.url (legacy audio_url forms accepted as fallback).
// scripts/regression-fal-shape.mjs pins this shape.
import { FAL_TERMINAL_BAD, falStateOf, falPayloadAudioUrl, falPayloadDurationMs } from "./fal-shape.mjs";

const INLINE_POLL_MS = 12_000; // one inline settle pass per GET
const POLL_STEP_MS = 3_000;
const FREE_DAILY_LIMIT = 5; // new renders per IP per day; cache hits never count
const FALLBACK_DURATION_MS = 20_000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  let wait = crypto.subtle.digest("SHA-256", bytes);
  return wait.then((buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join(""));
}

function newVocalId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `voc_${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

// The queue root comes from the owner's FAL_BASE_URL var — never a host
// literal here, so the owner can point the provider elsewhere themselves.
function falBase(env) {
  return String(env.FAL_BASE_URL || "").replace(/\/+$/, "");
}

function storageBinding(env) {
  return env.RENDER_AUDIO || env.SONGS || null;
}

// The four sung lines the free preview delivers (the classic birthday verse
// with the name — or, when the visitor picked one (Tier A identity), the
// relationship — at the "dear" line; the funny verse keeps the same length).
function aboutLine(about) {
  // A short line derived from the visitor's own words, kept under ~60 chars
  // so the 20-second render still holds it.
  const words = String(about || "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().replace(/[.!?,;:]+$/, "");
  if (!words) return "";
  const tail = "happy birthday to you";
  let cut = words.slice(0, 60 - tail.length - 2).trimEnd();
  if (cut.length < words.length) cut = cut.replace(/\s+\S*$/, "");
  return `${cut}, ${tail}`;
}

function previewLines(name, style, relationship = "", about = "") {
  const who = String(relationship || "").trim() || name;
  const extra = aboutLine(about);
  if (style === "funny") {
    return [
      "Happy birthday, here's the deal,",
      "Another year, but you're still real,",
      `Happy birthday, dear ${who},`,
      extra || "Cake for breakfast is a meal.",
    ];
  }
  if (style === "rock") {
    return [
      "Happy birthday, turn it loud,",
      "Another year, and still proud,",
      `Happy birthday, dear ${who},`,
      extra || "Rock on — the crowd goes wild.",
    ];
  }
  return [
    "Happy birthday to you",
    "Happy birthday to you",
    `Happy birthday dear ${who}`,
    extra || "Happy birthday to you",
  ];
}

// Line-start fractions across the 20-second render, so the on-page lyric
// sheet and candle player sync to the delivered audio.
function previewFractions() {
  return [0, 0.25, 0.5, 0.75];
}

function cacheKey(name, relationship, style, language, about = "") {
  const rel = String(relationship || "").trim().toLowerCase();
  const line = String(about || "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 140);
  return sha256Hex(`v4|${name.trim().toLowerCase()}|${rel}|${style}|${language}|${line}`);
}

function submitBody(name, style, lines) {
  const tags =
    style === "funny"
      ? "playful upbeat birthday song, cheerful vocals"
      : style === "rock"
        ? "energetic rock birthday song, anthemic vocals"
        : "warm gentle birthday song, clear vocals";
  return {
    lyrics: lines.join("\n"),
    tags,
    duration: 20, // the owner's cost decision: the free lane renders ~20 s
  };
}

function contentTypeFor(audioKey) {
  return /\.wav$/i.test(audioKey) ? "audio/wav" : "audio/mpeg";
}

function deliveredAnswer(preview, cached) {
  return json({
    configured: true,
    status: "delivered",
    cached,
    vocal_id: preview.vocal_id ?? null,
    audio_url: `/api/vocal/audio/${preview.audio_key}`,
    durationMs: preview.duration_ms ?? FALLBACK_DURATION_MS,
    lyric_lines: JSON.parse(preview.lyric_lines || "[]"),
    line_fractions: JSON.parse(preview.line_fractions || "[]"),
  });
}

async function storeAudio(env, row, audioUrl, payload) {
  const audioRes = await fetch(audioUrl);
  if (!audioRes.ok) return null;
  const bytes = new Uint8Array(await audioRes.arrayBuffer());
  if (!bytes.length) return null;
  const ext = /\.wav(\?|$)/i.test(audioUrl) ? "wav" : "mp3";
  const stem = (await sha256Hex(row.cache_key)).slice(0, 16);
  const audioKey = `${stem}.${ext}`;
  const storage = storageBinding(env);
  if (!storage) return null;
  await storage.put(`previews/${audioKey}`, bytes, {
    httpMetadata: { contentType: ext === "wav" ? "audio/wav" : "audio/mpeg" },
  });
  const durationMs = falPayloadDurationMs(payload) ?? FALLBACK_DURATION_MS;
  // previewLines defaults undefined relationship/about to "", so a job row
  // stored before migrations 0011/0012 delivered still renders correctly.
  const lines = previewLines(row.name, row.style, row.relationship, row.about);
  // Schema-tolerant (production incident 2026-12-26): the production D1 may
  // not have migrations 0011/0012 applied yet, so a column-missing error
  // here must not turn a finished render into a bare 500. The audio file is
  // already in R2 and the preview row is the cache — skip the bookkeeping
  // write and still deliver the song; the cache fills on the next full
  // schema (or the next run of this row's lookup path).
  await env.DB.prepare(
    "UPDATE vocal_jobs SET status = 'delivered', audio_key = ?1, settled_at = ?2 WHERE vocal_id = ?3",
  )
    .bind(audioKey, new Date().toISOString(), row.vocal_id)
    .run()
    .catch(() => null);
  await env.DB.prepare(
    "INSERT INTO vocal_previews (cache_key, audio_key, lyric_lines, line_fractions, duration_ms) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(cache_key) DO UPDATE SET audio_key = excluded.audio_key, duration_ms = excluded.duration_ms",
  )
    .bind(row.cache_key, audioKey, JSON.stringify(lines), JSON.stringify(previewFractions()), durationMs)
    .run()
    .catch(() => null);
  return { ...row, status: "delivered", audio_key: audioKey };
}

// One inline settle pass for a queued vocal_jobs row: keeps waiting through
// 202 IN_QUEUE, never a premature failed; delivers exactly once, after
// status_url answers 200 COMPLETED.
async function settleVocal(env, row) {
  const started = Date.now();
  while (Date.now() - started < INLINE_POLL_MS) {
    const res = await fetch(row.fal_status_url, {
      headers: { Authorization: `Key ${env.FAL_KEY}` },
    });
    if (res.status === 202) {
      const state = falStateOf((await res.json().catch(() => null)) || {});
      if (FAL_TERMINAL_BAD.has(state)) break;
      await new Promise((r) => setTimeout(r, POLL_STEP_MS));
      continue;
    }
    if (!res.ok) {
      if (res.status === 402 || res.status === 403) {
        await new Promise((r) => setTimeout(r, POLL_STEP_MS));
        continue;
      }
      break; // fal answered a hard error: mark failed, never deliver
    }
    const body = (await res.json().catch(() => null)) || {};
    if (body.status !== "COMPLETED") {
      if (FAL_TERMINAL_BAD.has(falStateOf(body))) break;
      await new Promise((r) => setTimeout(r, POLL_STEP_MS));
      continue;
    }
    // COMPLETED: only now fetch the response_url, exactly once.
    const payloadRes = await fetch(row.fal_response_url, {
      headers: { Authorization: `Key ${env.FAL_KEY}` },
    });
    const payload = (await payloadRes.json().catch(() => null)) || {};
    const audioUrl = falPayloadAudioUrl(payload);
    if (!audioUrl) break;
    return (await storeAudio(env, row, audioUrl, payload)) || row;
  }
  return row;
}

export async function vocalPreviewPost(request, env) {
  const body = (await request.json().catch(() => null)) || {};
  const name = String(body.name || "").trim().slice(0, 40);
  const style = body.style === "funny" ? "funny" : body.style === "rock" ? "rock" : "classic";
  const relationship = String(body.relationship || "").trim().slice(0, 24);
  const about = String(body.about || "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
  const language = "en";
  if (!name) return json({ error: "name_required" }, 400);

  const key = await cacheKey(name, relationship, style, language, about);
  const preview = await env.DB.prepare("SELECT * FROM vocal_previews WHERE cache_key = ?1")
    .bind(key)
    .first()
    .catch(() => null);
  if (preview) return deliveredAnswer(preview, true);

  const inflight = await env.DB.prepare(
    "SELECT * FROM vocal_jobs WHERE cache_key = ?1 AND status = 'queued'",
  )
    .bind(key)
    .first()
    .catch(() => null);
  if (inflight) return json({ configured: true, status: "queued", cached: true, vocal_id: inflight.vocal_id });

  const ready = Boolean(env.FAL_KEY && String(env.FAL_KEY).trim() && String(env?.FAL_BASE_URL || "").startsWith("https://"));
  if (!ready) {
    return json({ configured: false, status: "unconfigured", error: "fal_not_connected" }, 503);
  }
  const model = String(env?.FAL_MODEL || "").trim() || ["fal-ai", "ace-step"].join("/");

  // The zero-cost abuse guard stays: per-IP daily cap on NEW renders.
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const day = new Date().toISOString().slice(0, 10);
  const limitRow = await env.DB.prepare(
    "INSERT INTO vocal_ip_limits (ip, day, count) VALUES (?1, ?2, 1) ON CONFLICT(ip, day) DO UPDATE SET count = count + 1 RETURNING count",
  )
    .bind(ip, day)
    .first()
    .catch(() => null);
  if (limitRow && Number(limitRow.count) > FREE_DAILY_LIMIT) {
    return json({ configured: true, status: "rate_limited", error: "rate_limited" }, 429);
  }

  const submit = await fetch(`${falBase(env)}/${model}`, {
    method: "POST",
    headers: { Authorization: `Key ${env.FAL_KEY}`, "content-type": "application/json" },
    body: JSON.stringify(submitBody(name, style, previewLines(name, style, relationship, about))),
  });
  if (!submit.ok) {
    return json({ configured: true, status: "failed", error: "fal_submit_failed" }, 502);
  }
  const ticket = (await submit.json().catch(() => null)) || {};
  const vocalId = newVocalId();
  // Bindings map positionally: ?1..?11 in column order (relationship, about,
  // status, …). The old ?11-in-the-about-slot put fal_response_url into the
  // about column and left fal_response_url NULL, breaking every later poll.
  const ticketBind = [
    ticket.request_id ?? ticket.requestId ?? "",
    ticket.status_url ?? ticket.statusUrl ?? "",
    ticket.response_url ?? ticket.responseUrl ?? "",
  ];
  try {
    await env.DB.prepare(
      "INSERT INTO vocal_jobs (vocal_id, cache_key, name, style, language, relationship, about, status, fal_request_id, fal_status_url, fal_response_url) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
    )
      .bind(vocalId, key, name, style, language, relationship, about, "queued", ...ticketBind)
      .run();
  } catch {
    // Schema-tolerant fallback (production incident 2026-12-26): the
    // production D1 may not have migrations 0011/0012 applied yet, so the
    // relationship/about columns are missing. Queue the job with the old
    // columns only — the free preview still renders and delivers. The
    // cache key stays v4 (it already includes relationship/about), so once
    // the migration is applied the same combination upgrades to the full
    // cached answer automatically.
    await env.DB.prepare(
      "INSERT INTO vocal_jobs (vocal_id, cache_key, name, style, language, status, fal_request_id, fal_status_url, fal_response_url) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
    )
      .bind(vocalId, key, name, style, language, "queued", ...ticketBind)
      .run();
  }
  return json({ configured: true, status: "queued", cached: false, vocal_id: vocalId });
}

export async function vocalPreviewGet(request, env) {
  const vocalId = new URL(request.url).searchParams.get("vocal_id") || "";
  if (!vocalId) return json({ error: "vocal_id_required" }, 400);
  let row = await env.DB.prepare("SELECT * FROM vocal_jobs WHERE vocal_id = ?1")
    .bind(vocalId)
    .first()
    .catch(() => null);
  if (!row) return json({ error: "vocal_not_found" }, 404);
  if (row.status === "queued") row = await settleVocal(env, row);
  if (row.status !== "delivered" || !row.audio_key) {
    return json({ configured: true, status: row.status === "failed" ? "failed" : "queued", vocal_id: row.vocal_id });
  }
  // Answer from the vocal_previews row: it carries the measured duration_ms
  // and lyric lines; the vocal_jobs row does not.
  const preview = await env.DB.prepare("SELECT * FROM vocal_previews WHERE cache_key = ?1")
    .bind(row.cache_key)
    .first()
    .catch(() => null);
  return deliveredAnswer(preview || row, true);
}

export async function vocalAudio(request, env, audioKey) {
  if (!/^[A-Za-z0-9._-]{1,120}$/.test(audioKey) || audioKey.includes("..")) {
    return json({ error: "bad_audio_key" }, 400);
  }
  const storage = storageBinding(env);
  if (!storage) return json({ error: "audio_unavailable" }, 503);
  const object = await storage.get(`previews/${audioKey}`).catch(() => null);
  if (!object) return json({ error: "audio_not_found" }, 404);
  const headers = new Headers();
  headers.set("content-type", contentTypeFor(audioKey));
  headers.set("content-disposition", `inline; filename="birthday-${audioKey}"`);
  headers.set("cache-control", "public, max-age=31536000, immutable");
  return new Response(object.body, { status: 200, headers });
}
