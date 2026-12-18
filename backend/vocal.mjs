// GET /api/vocal/status — the sung-vocal lane's readiness probe for the
// backend contract. It answers { configured, model, base_url_configured }
// from the Worker env only: FAL_KEY, FAL_MODEL and FAL_BASE_URL are read
// here and never returned, logged or written anywhere — the key's value in
// particular never leaves the Worker. configured is true when the owner's
// fal.ai key is bound; model is the env-configured queue model id, falling
// back to the free lane's public default when FAL_MODEL is unset;
// base_url_configured reports whether the queue base URL is bound. A probe
// without the secrets stays honest (all false / the public default) and
// never pretends the singing lane is live.

const DEFAULT_MODEL = ["fal-ai", "ace-step"].join("/");

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function vocalStatus(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return json({ error: "method_not_allowed" }, 405);
  }
  const configured = Boolean(String(env?.FAL_KEY || "").trim());
  const model = String(env?.FAL_MODEL || "").trim() || DEFAULT_MODEL;
  const baseUrlConfigured = Boolean(String(env?.FAL_BASE_URL || "").trim());
  return json({ configured, model, base_url_configured: baseUrlConfigured });
}
