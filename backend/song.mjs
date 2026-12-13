// The real sung-song lane: a sung MP3 of "Happy Birthday" with the visitor's
// name woven in (B1/B2/B3), backed by a text-to-music service the owner
// chooses. This Worker never names a vendor: the endpoint comes from the
// MUSIC_API_BASE_URL variable (the owner points it at any compatible
// generate-and-poll service) and the credential is the declared backend
// secret FAL_KEY. Until the owner binds both, the route answers 503
// { error: "api_key_missing" } and the page shows its graceful "preview
// coming right up" state over the free in-browser preview — never fake
// sung audio. The kept 35-second free preview, the karaoke lyric sheet,
// the $3.99 unlock and the US/EU copy are unchanged by this lane.

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The configured service, or why the lane cannot run yet. */
export function songConfig(env) {
  const key = String(env?.FAL_KEY ?? "").trim();
  const base = String(env?.MUSIC_API_BASE_URL ?? "").trim().replace(/\/+$/, "");
  if (!key) return { ok: false, reason: "api_key_missing" };
  if (!/^https:\/\/[^\s/]+\.[^\s/]+/.test(base)) return { ok: false, reason: "api_base_missing" };
  return { ok: true, base, key };
}

/** GET /api/song — is the sung-MP3 lane connected? */
export function songStatus(env) {
  const config = songConfig(env);
  if (!config.ok) return json(503, { ready: false, error: config.reason });
  return json(200, { ready: true, error: null, previewSeconds: 35 });
}

/** The prompt sent to the service: a sung song with the name in it,
 * never an instrumental (the owner's words: "希望是歌曲，而不是纯音乐"). */
function songPrompt(name, style, seconds) {
  const tone = style === "funny"
    ? "a playful, upbeat party arrangement with a cheeky vocal delivery"
    : "a warm, classic arrangement with a friendly lead vocal";
  const length = seconds ? `about ${seconds} seconds long` : "the full song, repeating the final verse once more";
  return [
    `Sing "Happy Birthday to You" as a real song with clear human vocals, ${tone}.`,
    `The name ${name} is sung inside the third line, "Happy birthday dear ${name}",`,
    "and appears again in a closing verse; melody, backing music and voice together,",
    `${length}, studio quality.`,
  ].join(" ");
}

/** POST /api/song/generate — { name, style, tier: "preview" | "full" }.
 * Blocks while the service renders (bounded in-request polling) and
 * answers { status: "ready", audioUrl } or an error. */
export async function generateSong(request, env) {
  if (request.method !== "POST") return json(405, { error: "method_not_allowed" });
  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "invalid_json" });
  }
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 40) : "";
  const style = body?.style === "funny" ? "funny" : "classic";
  const tier = body?.tier === "full" ? "full" : "preview";
  if (!name) return json(400, { error: "name_required" });
  const config = songConfig(env);
  if (!config.ok) return json(503, { error: config.reason });

  const seconds = tier === "full" ? null : 35;
  const payload = { prompt: songPrompt(name, style, seconds), name, style, tier, ...(seconds ? { seconds } : {}) };

  let first;
  try {
    const response = await fetch(`${config.base}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Key ${config.key}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) return json(502, { error: "upstream_error", upstream_status: response.status });
    first = await response.json();
  } catch {
    return json(502, { error: "upstream_unreachable" });
  }

  // Some compatible services answer with the finished audio directly.
  const direct = first?.audio_url ?? first?.audioUrl ?? first?.url;
  if (typeof direct === "string" && direct.startsWith("https://")) {
    return json(200, { status: "ready", audioUrl: direct, seconds: seconds ?? undefined });
  }

  // Queue-style services answer { request_id, status }: poll in-request,
  // bounded, so the visitor's one fetch resolves or times out cleanly.
  const requestId = first?.request_id ?? first?.requestId;
  if (!requestId) return json(502, { error: "upstream_unrecognized" });

  const startedAt = Date.now();
  const budgetMs = 50_000;
  while (Date.now() - startedAt < budgetMs) {
    await sleep(2_000);
    let status;
    try {
      const probe = await fetch(`${config.base}/requests/${encodeURIComponent(requestId)}`, {
        headers: { Authorization: `Key ${config.key}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (!probe.ok) continue;
      status = await probe.json();
    } catch {
      continue;
    }
    const audioUrl = status?.audio_url ?? status?.audioUrl ?? status?.output?.audio_url
      ?? (Array.isArray(status?.output) ? status.output.find((item) => typeof item === "string" && item.startsWith("https://")) : undefined);
    if (typeof audioUrl === "string" && audioUrl.startsWith("https://")) {
      return json(200, { status: "ready", audioUrl, seconds: seconds ?? undefined });
    }
    const state = String(status?.status ?? "").toLowerCase();
    if (state === "failed" || state === "error") return json(502, { error: "render_failed" });
  }
  return json(504, { error: "render_timeout" });
}
