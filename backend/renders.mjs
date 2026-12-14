// /api/renders — the paid tier's cloud studio-voice render. The owner's own
// ElevenLabs key sings the name on the server; free visitors never reach this
// route (the browser song is free, unlimited and stays on their device, so
// the plan's zero-cost promise holds). Backend contract: POST /api/renders
// { name (1-30), style classic|funny, language en|es|fr|de|hi|zh,
// max_seconds 30|60 } answers { render_id, status, renders_remaining }; a
// caller without a cloud allowance gets 403 {"error":"upgrade_required"};
// without the owner's key 503 {"error":"elevenlabs_not_connected"}; past
// 6 renders a minute 429 {"error":"rate_limited"}. GET /api/renders/:id (and
// :id/audio) is the buyer's follow-up: { render_id, status "done"|"failed",
// audio_url, error }, 404 for anyone who is not the render's buyer.

import { sessionAccount } from "./auth.mjs";
import { TIERS } from "./pay.mjs";

// A warm stock voice; the owner can pin another with ELEVENLABS_VOICE_ID.
const DEFAULT_VOICE = "21m00Tcm4TlvDq8ikWAM";
const MODEL_ID = "eleven_multilingual_v2";
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 6;
const LANGUAGES = ["en", "es", "fr", "de", "hi", "zh"];

const LYRICS = {
  classic: {
    en: (n) => `Happy birthday to you. Happy birthday to you. Happy birthday, dear ${n}. Happy birthday to you. Happy birthday, dear ${n}, may your brightest wishes come true. Happy birthday to you.`,
    es: (n) => `Cumpleaños feliz. Cumpleaños feliz. Te deseamos, ${n}, cumpleaños feliz. Que cumplas muchos más, que cumplas muchos más, ${n}, que cumplas muchos más.`,
    fr: (n) => `Joyeux anniversaire. Joyeux anniversaire. Joyeux anniversaire, ${n}. Joyeux anniversaire. Que cette journée soit douce, pleine de rires et de lumière, ${n}. Joyeux anniversaire.`,
    de: (n) => `Zum Geburtstag viel Glück. Zum Geburtstag viel Glück. Lieber, liebe ${n}, zum Geburtstag viel Glück. Wie schön, dass du geboren bist, ${n}.`,
    hi: (n) => `Janamdin mubarak ho. Janamdin mubarak ho. Pyare ${n}, janamdin mubarak ho. Khushiyan barse aap par, ${n}. Janamdin mubarak ho.`,
    zh: (n) => `祝你生日快乐。祝你生日快乐。祝${n}生日快乐。祝你生日快乐。愿你的每个愿望都实现，${n}。祝你生日快乐。`,
  },
  funny: {
    en: (n) => `Happy birthday to you. You're another year askew. Happy birthday, dear ${n}. The last slice is saved for you. Officially older, allegedly wiser, still blaming the dog for the broken freezer. Happy birthday, ${n}. Grow old, never up.`,
    es: (n) => `Cumpleaños feliz, ${n}, ya sabes cómo es: otro añito más y las velas ni ves. Feliz, feliz en tu día, ${n}. Que el pastel sea tuyo y nadie te lo quite. ¡Feliz cumpleaños!`,
    fr: (n) => `Joyeux anniversaire, ${n}. Encore un an de plus et toujours aussi malin. Souffle les bougies vite, avant que le gâteau ne s'envole. Joyeux anniversaire, ${n}!`,
    de: (n) => `Zum Geburtstag viel Glück, ${n}, und noch mehr Glück beim Kuchen: Er ist deins, wir nicken. Höher, schneller, älter — aber niemals erwachsen. Alles Gute zum Geburtstag, ${n}!`,
    hi: (n) => `Janamdin mubarak, ${n}! Cake poora tumhara, koi haath na lagaye. Candle count karne mein hi umar ho jayegi, ${n}. Janamdin mubarak ho, dil se!`,
    zh: (n) => `祝你生日快乐，${n}。蛋糕归你，谁也别想动。蜡烛多到数不清，愿望许到笑出声。${n}，生日快乐，永远十八！`,
  },
};

function json(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function currentPeriod() {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function cleanName(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .slice(0, 30);
}

function lyricText(name, style, language) {
  const build = LYRICS[style]?.[language] || LYRICS.classic.en;
  return build(name);
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(text) {
  const bin = atob(String(text || ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function randomId(prefix) {
  const b = new Uint8Array(9);
  crypto.getRandomValues(b);
  return prefix + [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// The caller's cloud allowance: a subscription quota for this month, or pack
// credits that never expire.
async function allowanceFor(env, accountId, tierId) {
  const tier = TIERS[tierId] ?? TIERS.free;
  if (tier.pack_credits) {
    const row = await env.DB.prepare("SELECT pack_credits FROM plans WHERE account_id = ? LIMIT 1")
      .bind(accountId)
      .first();
    return { kind: "pack", total: tier.pack_credits, remaining: Math.max(0, row?.pack_credits ?? 0) };
  }
  if ((tier.cloud_renders_per_month ?? 0) > 0) {
    const row = await env.DB.prepare("SELECT cloud_renders FROM usage_counters WHERE period = ? AND account_id = ? LIMIT 1")
      .bind(currentPeriod(), accountId)
      .first();
    const total = tier.cloud_renders_per_month;
    return { kind: "monthly", total, remaining: Math.max(0, total - (row?.cloud_renders ?? 0)) };
  }
  return { kind: "none", total: 0, remaining: 0 };
}

export async function renderCreate(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let body = null;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_request" }, 400);
  }
  const name = cleanName(body?.name);
  const style = body?.style === "funny" || body?.style === "classic" ? body.style : null;
  const language = LANGUAGES.includes(body?.language) ? body.language : null;
  const seconds = Number(body?.max_seconds);
  const maxSeconds = seconds === 30 || seconds === 60 ? seconds : null;
  if (!name || !style || !language || !maxSeconds) return json({ error: "invalid_request" }, 400);
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);

  const session = await sessionAccount(request, env).catch(() => null);
  if (!session) return json({ error: "upgrade_required" }, 403);
  let tierId = "free";
  try {
    const row = await env.DB.prepare("SELECT tier FROM plans WHERE account_id = ? LIMIT 1")
      .bind(session.account_id)
      .first();
    tierId = row?.tier || "free";
  } catch {
    tierId = "free";
  }
  const tier = TIERS[tierId] ?? TIERS.free;
  if ((tier.cloud_renders_per_month ?? 0) <= 0 && !tier.pack_credits) {
    return json({ error: "upgrade_required" }, 403);
  }
  if (maxSeconds > (tier.max_song_seconds ?? 30)) return json({ error: "upgrade_required" }, 403);
  if (!env.ELEVENLABS_API_TOKEN) return json({ error: "elevenlabs_not_connected" }, 503);

  try {
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM renders WHERE account_id = ? AND created_at > ? LIMIT 1")
      .bind(session.account_id, Date.now() - RATE_WINDOW_MS)
      .first();
    if ((recent?.n ?? 0) >= RATE_MAX) return json({ error: "rate_limited" }, 429);
  } catch {
    /* a counting failure must not block a paying buyer */
  }

  const allowance = await allowanceFor(env, session.account_id, tierId).catch(() => ({ kind: "none", total: 0, remaining: 0 }));
  if (allowance.remaining <= 0) return json({ error: "upgrade_required" }, 403);

  const renderId = randomId("r_");
  const origin = new URL(request.url).origin;
  await env.DB.prepare(
    "INSERT INTO renders (render_id, account_id, status, name, style, language, audio_url, audio_b64, created_at) VALUES (?, ?, 'rendering', ?, ?, ?, NULL, NULL, ?)"
  )
    .bind(renderId, session.account_id, name, style, language, Date.now())
    .run();

  // The render is one synchronous ElevenLabs call: the POST answers when the
  // song is ready, so GET /api/renders/:id always finds a finished row.
  let audioBuffer = null;
  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${env.ELEVENLABS_VOICE_ID || DEFAULT_VOICE}`, {
      method: "POST",
      headers: { "xi-api-key": env.ELEVENLABS_API_TOKEN, "content-type": "application/json", accept: "audio/mpeg" },
      body: JSON.stringify({
        text: lyricText(name, style, language),
        model_id: MODEL_ID,
        voice_settings: { stability: 0.5, similarity_boost: 0.75, style: style === "funny" ? 0.6 : 0.2 },
      }),
    });
    if (res.ok) {
      const raw = await res.arrayBuffer();
      if (raw.byteLength > 0 && raw.byteLength < 4_500_000) audioBuffer = raw;
    }
  } catch {
    audioBuffer = null;
  }

  if (!audioBuffer) {
    // The provider failed: nothing is consumed, the row says failed honestly.
    await env.DB.prepare("UPDATE renders SET status = 'failed', audio_url = NULL, audio_b64 = NULL WHERE render_id = ?")
      .bind(renderId)
      .run();
    return json({ render_id: renderId, status: "failed", renders_remaining: allowance.remaining, error: "render_failed" });
  }

  const audioUrl = `${origin}/api/renders/${renderId}/audio`;
  const audioB64 = toBase64(audioBuffer);
  if (allowance.kind === "pack") {
    await env.DB.prepare("UPDATE plans SET pack_credits = pack_credits - 1 WHERE account_id = ? AND pack_credits > 0")
      .bind(session.account_id)
      .run();
  } else {
    await env.DB.prepare(
      "INSERT INTO usage_counters (period, account_id, cloud_renders, browser_generations) VALUES (?, ?, 1, 0) ON CONFLICT(period, account_id) DO UPDATE SET cloud_renders = cloud_renders + 1"
    )
      .bind(currentPeriod(), session.account_id)
      .run();
  }
  await env.DB.prepare("UPDATE renders SET status = 'done', audio_url = ?, audio_b64 = ? WHERE render_id = ?")
    .bind(audioUrl, audioB64, renderId)
    .run();
  return json({ render_id: renderId, status: "done", renders_remaining: Math.max(0, allowance.remaining - 1) });
}

async function ownRender(request, env, renderId) {
  const session = await sessionAccount(request, env).catch(() => null);
  if (!session) return { error: json({ error: "auth_required" }, 401) };
  try {
    const row = await env.DB.prepare("SELECT render_id, account_id, status, audio_url, audio_b64 FROM renders WHERE render_id = ? LIMIT 1")
      .bind(renderId)
      .first();
    if (!row || row.account_id !== session.account_id) return { error: json({ error: "not_found" }, 404) };
    return { row };
  } catch {
    return { error: json({ error: "not_found" }, 404) };
  }
}

export async function renderGet(request, env, renderId) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const found = await ownRender(request, env, renderId);
  if (found.error) return found.error;
  const done = found.row.status === "done";
  return json({
    render_id: found.row.render_id,
    status: done ? "done" : "failed",
    audio_url: done ? found.row.audio_url : null,
    error: done ? null : "render_failed",
  });
}

export async function renderAudio(request, env, renderId) {
  const found = await ownRender(request, env, renderId);
  if (found.error) return found.error;
  if (!found.row.audio_b64) return json({ error: "not_found" }, 404);
  return new Response(fromBase64(found.row.audio_b64), {
    status: 200,
    headers: {
      "content-type": "audio/mpeg",
      "cache-control": "private, no-store",
      "content-disposition": `inline; filename="birthday-${renderId}.mp3"`,
    },
  });
}
