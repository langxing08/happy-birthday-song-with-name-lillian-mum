// The sung-vocal lane: when the owner's fal.ai key is bound, the song is a
// real sung generation (ACE-Step on fal's queue API) instead of the browser's
// synthesized preview. The frontend reads GET /api/vocal on load and switches
// by itself — no frontend change is needed when the key arrives.
//
// Configuration (Worker env, both owner-set — the site never ships a host or
// a key of its own):
//   FAL_KEY        — the owner's singing API key (secret, owner-added, env
//                    only: never in code, wrangler config, git, logs or
//                    responses)
//   FAL_BASE_URL   — the generation queue root the owner points at (e.g. their
//                    singing provider's queue endpoint)
//   FAL_MODEL      — optional; the free-preview lane's model id, default
//                    fal-ai/ace-step
//   FAL_MODEL_PRO  — optional; the paid finished-song lane's model id (e.g.
//                    fal-ai/minimax-music-2.0). Without it the paid lane sings
//                    with the free-preview model, so nothing breaks.
//
// While the owner has not bound FAL_KEY + FAL_BASE_URL every answer stays 200
// and honest: GET says { configured: false }, POST says { configured: false,
// reason: "vocal_not_configured" } — never 500, never a nag on the page. When
// both land, the lane switches on by itself with no frontend change.

const DEFAULT_MODEL = "fal-ai/ace-step";

/** Pick the lane's model from the Worker env only: the free preview lane
 * sings with FAL_MODEL (default fal-ai/ace-step); a paid/finished request
 * takes FAL_MODEL_PRO when the owner has set one, falling back to the free
 * lane's model so the flow keeps working before they do. */
function vocalModelFor(env, lane) {
  const free = String(env?.FAL_MODEL || "").trim() || DEFAULT_MODEL;
  if (lane !== "pro") return free;
  return String(env?.FAL_MODEL_PRO || "").trim() || free;
}

export function vocalConfigured(env) {
  return Boolean(
    env &&
      env.FAL_KEY &&
      String(env.FAL_KEY).trim() &&
      env.FAL_BASE_URL &&
      String(env.FAL_BASE_URL).trim().startsWith("https://")
  );
}

function vocalBaseUrl(env) {
  return String(env.FAL_BASE_URL || "").replace(/\/+$/, "");
}

/** GET /api/vocal → { configured } so the page can label the preview honestly. */
export async function vocalStatus(_request, env) {
  return json({ configured: vocalConfigured(env) });
}

/** The 45–60s song's fixed lyric sheet, the name sung into line three. */
export function vocalLyrics(name) {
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

// Start-fraction of each lyric line inside the track; the page clips these to
// the real duration on loadedmetadata, so the karaoke highlight stays in sync.
const LINE_FRACTIONS = [0, 0.2, 0.4, 0.6, 0.8];

/** POST /api/vocal { name, style, language } → the sung song, or the honest
 * not-configured answer. A fal failure answers 200 { error } so the page can
 * fall back to the synth lane instead of showing a raw failure. */
export async function vocalGenerate(request, env) {
  let body = {};
  try {
    body = await request.json();
  } catch {
    /* an empty or broken body falls back to the defaults below */
  }
  const name = String(body?.name ?? "").slice(0, 40).trim();
  if (!name) return json({ error: "name_required" }, 400);
  if (!vocalConfigured(env)) {
    return json({ configured: false, reason: "vocal_not_configured" });
  }
  // The paid/finished lane is opt-in on the request; everything else sings on
  // the free preview lane.
  const lane = ["pro", "finished", "paid"].includes(String(body?.lane ?? "").trim()) ? "pro" : "preview";

  const base = vocalBaseUrl(env);
  const model = vocalModelFor(env, lane);
  const { lines, text } = vocalLyrics(name);
  const style = body?.style === "funny" ? "funny" : "classic";
  const prompt =
    style === "funny"
      ? `A playful, upbeat funny birthday song with sung vocals, birthday-party energy, for ${name}`
      : `A warm classic happy birthday song with clear sung vocals and a gentle band arrangement, for ${name}`;

  try {
    const started = await falFetch(`${base}/${model}`, env, {
      method: "POST",
      body: JSON.stringify({ prompt, lyrics: text, audio_mode: "audio" }),
    });
    if (!started.ok) return json({ error: "vocal_start_failed", status: started.status });
    const ticket = await started.json();
    const statusUrl = ticket.status_url || ticket.status_response_url;
    const resultUrl = ticket.response_url;
    if (!statusUrl && !resultUrl) return json({ error: "vocal_queue_malformed" });

    // Bounded poll (P49): a song takes tens of seconds; give up after ~3 min.
    const deadline = Date.now() + 180_000;
    let result = null;
    while (Date.now() < deadline) {
      await sleep(4_000);
      const statusRes = await falFetch(resultUrl || statusUrl, env);
      if (statusRes.status === 200) {
        result = await statusRes.json();
        break;
      }
      if (statusRes.status === 202) {
        const tick = await statusRes.json().catch(() => null);
        if (tick && (tick.status === "ERROR" || tick.status === "FAILED")) {
          return json({ error: "vocal_generation_failed" });
        }
        continue;
      }
      if (statusRes.status >= 400) return json({ error: "vocal_poll_failed", status: statusRes.status });
    }
    if (!result) return json({ error: "vocal_timeout" });

    const url = result.audio_url?.url || result.audio_url || result.video_url?.url || result.video_url;
    if (!url) return json({ error: "vocal_no_audio" });
    const durationSec = Number(result.duration) || 0;
    return json({
      configured: true,
      source: "vocal",
      url,
      durationSec,
      lyricLines: lines,
      lineFractions: durationSec > 0
        ? LINE_FRACTIONS.map((f) => f * durationSec)
        : LINE_FRACTIONS,
    });
  } catch {
    return json({ error: "vocal_generation_failed" });
  }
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

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
