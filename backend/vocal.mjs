// /api/vocal — the sung-vocal lane. The site sells a birthday song with a
// real singing voice, so once the owner binds their singing-service key and
// endpoint base, this route renders the song with the ACE-Step model
// (fal-ai/ace-step): the visitor's name woven into every lyric line,
// 45-60 seconds. Until then it answers an honest 2xx "not configured" and
// the page keeps its labelled synth fallback (synthesized music + a spoken
// name line, never presented as a sung song).
// FAL_KEY and FAL_URL are both the owner's own secrets (wrangler secret
// put), bound per the backend contract's *_BASE_URL pattern: this module
// hard-codes no upstream host — it only ever calls the base the owner
// pointed it at, so nothing here invents an endpoint or a placeholder.

const clampDuration = (seconds) => {
  const value = Number(seconds);
  if (!Number.isFinite(value)) return 50;
  return Math.min(60, Math.max(45, Math.round(value)));
};

// A sung verse whose every line carries the visitor's name — the owner's
// requirement: the name woven into each line, not one line only.
function sungLyrics(name, style) {
  const safe = name.trim().slice(0, 24);
  if (style === "funny") {
    return [
      `Happy birthday dear ${safe}`,
      `Another candle on the cake for ${safe}, hip hip hooray`,
      `${safe}, you are older than yesterday and twice as cheeky`,
      `Blow them out, dear ${safe}, and wish the year away`,
      `Happy birthday to you, ${safe}, sing it loud today`,
    ];
  }
  return [
    `Happy birthday dear ${safe}`,
    `Another year of sunshine, ${safe}, glowing on your way`,
    `Candles lit for ${safe}, one for every wish`,
    `Friends and family sing for ${safe}, a song you won't forget`,
    `Happy birthday to you, ${safe}, may your dreams come true`,
  ];
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// GET: the page reads this once so its labels are honest before any press —
// { configured: true } means a press will bring the sung vocal.
export function vocalConfig(request, env) {
  return json({ configured: Boolean(env.FAL_KEY && env.FAL_URL) });
}

export async function handleVocal(request, env) {
  if (request.method === "GET") return vocalConfig(request, env);
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  // Never a 500 while the owner's key or endpoint base is not bound: the
  // page's fallback depends on this honest 2xx shape.
  if (!env.FAL_KEY || !env.FAL_URL)
    return json({ configured: false, reason: "vocal_not_configured" });

  let body = {};
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 60) return json({ error: "invalid_name" }, 400);
  const style = body.style === "funny" ? "funny" : "classic";
  const voice = body.voice === "male" ? "male" : "female";
  const language = typeof body.language === "string" ? body.language.slice(0, 8) : "en";

  const lyrics = sungLyrics(name, style);
  const tags = `happy birthday song, ${style === "funny" ? "playful upbeat" : "warm"} ${voice} vocal, celebratory`;
  const duration = clampDuration(body.duration);

  const base = String(env.FAL_URL).trim().replace(/\/+$/, "");
  let upstream;
  try {
    upstream = await fetch(`${base}/fal-ai/ace-step`, {
      method: "POST",
      headers: { Authorization: `Key ${env.FAL_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ tags, lyrics: lyrics.join("\n"), duration }),
      signal: AbortSignal.timeout(150000),
    });
  } catch {
    return json({ error: "vocal_upstream_failed" }, 502);
  }
  if (!upstream.ok) return json({ error: "vocal_upstream_failed", status: upstream.status }, 502);
  const data = await upstream.json().catch(() => null);
  const audio = data && data.audio;
  const url = audio?.url ?? data?.audio_url ?? (Array.isArray(audio) ? audio[0]?.url : null);
  if (!url) return json({ error: "vocal_upstream_failed" }, 502);
  const contentType = String(audio?.content_type ?? "");
  const format = contentType.includes("mpeg") || /\.mp3($|\?)/.test(url) ? "mp3" : "wav";
  return json({
    configured: true,
    url,
    format,
    duration: Number(data?.duration) || duration,
    lyrics,
    tags,
    voice,
    style,
    language,
  });
}
