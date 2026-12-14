// The site's Worker-side contact route (backend contract: POST /api/_site/contact).
// The only server capability this product has: store a visitor's message in
// D1 for the owner's Studio inbox, with a per-IP burst limit. No email, no
// captcha, no third party.

const RATE_WINDOW_MINUTES = 60;
const RATE_MAX_PER_WINDOW = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function handleContact(request, env) {
  const url = new URL(request.url);
  // A visitor who opens the backend address directly gets the contact page,
  // never raw JSON or an error dump.
  if (request.method === "GET" || request.method === "HEAD") {
    return Response.redirect(new URL("/contact/", url.origin).toString(), 302);
  }
  if (request.method !== "POST") {
    return json(405, { error: "method_not_allowed" });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "invalid_json" });
  }
  const name = String(body?.name ?? "").trim().slice(0, 100);
  const email = String(body?.email ?? "").trim().slice(0, 200);
  const message = String(body?.message ?? "").trim().slice(0, 4000);
  if (!EMAIL_RE.test(email)) return json(400, { error: "invalid_email" });
  if (!message) return json(400, { error: "empty_message" });

  // Burst limit per connection: a hash of the visitor IP, never the IP itself.
  const ip = request.headers.get("cf-connecting-ip") ?? "";
  const ipHash = ip ? await sha256Hex(`${ip}::happy-birthday-song-contact`) : "";

  try {
    const recent = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM shipsite_contact_messages
       WHERE ip_hash = ?1 AND created_at > datetime('now', '-${RATE_WINDOW_MINUTES} minutes')`
    )
      .bind(ipHash)
      .first();
    if ((recent?.n ?? 0) >= RATE_MAX_PER_WINDOW) return json(429, { error: "rate_limited" });

    await env.DB.prepare(
      `INSERT INTO shipsite_contact_messages (name, email, message, ip_hash, created_at)
       VALUES (?1, ?2, ?3, ?4, datetime('now'))`
    )
      .bind(name, email, message, ipHash)
      .run();
  } catch (error) {
    console.error(`contact-store-failed:${error?.message ?? "unknown"}`);
    return json(500, { error: "storage_failed" });
  }
  return json(200, { ok: true });
}
