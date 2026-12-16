// /api/vocal — the sung-vocal lane (owner decision 2026-12-15: the product
// sells sung birthday songs, not synth music with a spoken name line).
// The singing model is ACE-Step on fal.ai, paid per second of audio by the
// owner's own FAL_KEY. The endpoint host is NOT hard-coded here: like the
// lyrics route's LLM_BASE_URL, the owner (or the plan once it approves the
// singing provider) sets VOCAL_BASE_URL at runtime and this Worker calls
// that host with the key. Until both are set the lane answers its honest
// not-connected state and the visitor keeps the free in-browser song.
// Contract the page depends on:
//   GET  → {configured:true,model} when the lane is bound, else
//          {configured:false,reason:"vocal_not_configured"} — always 200,
//          so the page can probe on load without an error path.
//   POST → the same honest 200 body while the lane is unbound (never 500,
//          never a nag); when bound it returns {configured:true,
//          source:"vocal",url,duration,lyricLines,lineFractions}. The page
//          auto-switches to this lane with no owner-facing change once the
//          key and base URL are bound.

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

const MODEL = "fal-ai/ace-step";
// The four-line melody the browser engine sings; the sung file keeps the
// same shape so the karaoke highlight means the same thing in both lanes.
const DEFAULT_LINE_FRACTIONS = [0.02, 0.27, 0.5, 0.77, 0.92];

function endpoint(env) {
  const base = String(env.VOCAL_BASE_URL ?? "").trim().replace(/\/+$/, "");
  return base ? `${base}/${MODEL}` : null;
}

function laneReady(env) {
  return Boolean(env.FAL_KEY) && Boolean(endpoint(env));
}

export async function vocalConfig(request, env) {
  return laneReady(env)
    ? json({ configured: true, model: MODEL })
    : json({ configured: false, reason: "vocal_not_configured" });
}

export async function vocalGenerate(request, env) {
  if (!env.FAL_KEY) return json({ configured: false, reason: "vocal_not_configured" });
  const url = endpoint(env);
  if (!url) return json({ configured: false, reason: "vocal_not_configured" });

  let body = {};
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const name = String(body.name ?? "").trim();
  const style = String(body.style ?? "classic").trim().slice(0, 40) || "classic";
  if (!name || name.length > 80) return json({ error: "invalid_name" }, 400);

  const lyricLines = [
    "Happy birthday to you",
    "Happy birthday to you",
    `Happy birthday dear ${name}`,
    "Happy birthday to you",
  ];
  const tone = style === "funny" ? "Playful, upbeat country-pop singalong" : "Warm, gentle acoustic singalong";
  const prompt = `${tone}. A birthday song sung by a clear human voice, with the name "${name}" sung inside the third line. Melody: the traditional Happy Birthday tune.`;

  // The endpoint answers synchronously; a minute covers a 45–60s render
  // (P49's bound: on timeout the visitor gets the honest error, not a
  // hang — the page's free lane is still right there).
  let made = null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    const response = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", authorization: `Key ${env.FAL_KEY}` },
      body: JSON.stringify({ prompt, lyrics: lyricLines.join("\n"), audio_mode: "sample" }),
    });
    clearTimeout(timer);
    if (response.ok) made = await response.json().catch(() => null);
  } catch {
    made = null;
  }
  const audio = made?.audio?.url ?? made?.audio_url ?? null;
  if (!audio) return json({ configured: true, error: "upstream_failed" }, 502);

  return json({
    configured: true,
    source: "vocal",
    model: MODEL,
    url: audio,
    // The client re-reads the real duration from the audio element's
    // metadata and re-derives the karaoke thresholds from it.
    duration: typeof made.duration === "number" ? made.duration : 0,
    lyricLines,
    lineFractions: DEFAULT_LINE_FRACTIONS,
  });
}
