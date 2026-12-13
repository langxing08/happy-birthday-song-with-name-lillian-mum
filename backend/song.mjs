// POST /api/song — real sung-song generation through the site's configured
// music API. The base URL and the key come from the Worker environment
// (MUSIC_API_BASE_URL + FAL_KEY); no provider host or SDK is hardcoded here.
// Without the key bound the route answers 503 {"error":"api_key_missing"} and
// the page shows its "preview coming right up" pending state — never fake
// audio. When the owner adds FAL_KEY the lane turns on by itself.

export async function handleSong(request, env) {
  if (request.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }
  const base = (env.MUSIC_API_BASE_URL || "").trim();
  const key = (env.FAL_KEY || "").trim();
  if (!base || !key) {
    return json({ error: "api_key_missing" }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const name = typeof body?.name === "string" ? body.name.slice(0, 80).trim() : "";
  const style = typeof body?.style === "string" ? body.style.slice(0, 40).trim() : "classic";
  if (!name) {
    return json({ error: "missing_name" }, 400);
  }

  let upstream;
  try {
    upstream = await fetch(base, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        prompt: `A warm, celebratory happy birthday song for ${name}, sung with real vocals, ${style} style, with the name sung clearly in each verse.`,
        lyrics: typeof body?.lyrics === "string" ? body.lyrics.slice(0, 4000) : undefined,
      }),
    });
  } catch {
    return json({ error: "upstream_unreachable" }, 502);
  }

  let data = null;
  try {
    data = await upstream.json();
  } catch {
    data = null;
  }
  if (!upstream.ok) {
    return json({ error: "upstream_error", status: upstream.status }, 502);
  }
  return json(data ?? { ok: true }, 200);
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
