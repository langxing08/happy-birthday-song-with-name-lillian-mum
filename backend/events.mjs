// The site's Worker-side events route — the analytics endpoint the page kit
// reports to (lib/shipsite-events.ts posts { name, path, props, sid } here).
// Aggregate counts of what visitors actually do, kept in D1
// (shipsite_events) for the owner's Studio. No cookies, no identifiers: a
// consented visit id (sid) is stored so QA's probes can be rate-limited,
// aggregate rows keep it empty. The store-side event names (checkout,
// purchase, refund) are recorded by the Worker's own selling flow and are
// never accepted from a page — this site has no selling flow, and the
// endpoint refuses those names with 400 without storing anything.
//
// Contract (owner-accounts.md):
// - POST /api/_site/events, body { name, path, props, sid }
// - name matches ^[a-z][a-z0-9_]{1,39}$, else 400
// - store-side-only names are refused with 400 and stored never
// - id "evt_" + 16 lowercase hex; occurred_at the Worker's own clock
// - a QA visit (x-shipsite-qa-visit header) is rate-limited; rows older
//   than 90 days are deleted
// - answers a 2xx (a refused body a 4xx), never 404

const NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;
const SID_RE = /^[0-9a-f]{16}$/;
// trial_task joins the store-side-only names: it is written by the Worker's
// own render settlement (backend/trial-task.mjs) with server-verified facts,
// never accepted from a browser.
const STORE_SIDE_ONLY = new Set(["checkout_started", "purchase", "refund", "checkout_completed", "trial_task"]);
const PATH_MAX_CHARS = 300;
const PROPS_MAX_CHARS = 1200;
const QA_RATE_PER_MINUTE = 120;

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function randomHex(chars) {
  const bytes = crypto.getRandomValues(new Uint8Array(chars / 2));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function handleEvents(request, env) {
  const url = new URL(request.url);
  // A visitor who opens the backend address directly lands on the site,
  // never raw JSON or an error dump.
  if (request.method === "GET" || request.method === "HEAD") {
    return Response.redirect(new URL("/", url.origin).toString(), 302);
  }
  if (request.method !== "POST") return json(405, { error: "method_not_allowed" });

  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "invalid_json" });
  }

  const name = String(body?.name ?? "");
  if (!NAME_RE.test(name)) return json(400, { error: "invalid_name" });
  if (STORE_SIDE_ONLY.has(name)) return json(400, { error: "worker_only_event" });

  const path = String(body?.path ?? "/");
  const safePath = path.startsWith("/") && path.length <= PATH_MAX_CHARS ? path.slice(0, PATH_MAX_CHARS) : "/";
  let props = "{}";
  if (body?.props && typeof body.props === "object" && !Array.isArray(body.props)) {
    try {
      const flat = {};
      for (const [key, value] of Object.entries(body.props).slice(0, 12)) {
        flat[key] = typeof value === "string" ? value.slice(0, 200) : value;
      }
      props = JSON.stringify(flat);
    } catch {
      props = "{}";
    }
    if (props.length > PROPS_MAX_CHARS) props = "{}";
  }
  const sidRaw = String(body?.sid ?? "");
  const sid = SID_RE.test(sidRaw) ? sidRaw : "";

  try {
    // A visitor we can tell apart (a consented visit id, or QA's probe
    // header) is rate-limited; an aggregate visitor has no identifier to
    // limit by and none is invented here.
    const rateKey = sid || String(request.headers.get("x-shipsite-qa-visit") ?? "").slice(0, 64);
    if (rateKey) {
      const recent = await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM shipsite_events
         WHERE sid = ?1 AND occurred_at > datetime('now', '-1 minutes')`
      )
        .bind(rateKey)
        .first();
      if ((recent?.n ?? 0) >= QA_RATE_PER_MINUTE) return json(429, { error: "rate_limited" });
    }

    await env.DB.prepare(
      `INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid)
       VALUES (?1, ?2, ?3, ?4, datetime('now'), ?5)`
    )
      .bind(`evt_${randomHex(16)}`, name, safePath, props, sid)
      .run();

    // Old rows are worthless: ~2% of writes sweep what passed 90 days.
    if (Math.random() < 0.02) {
      await env.DB.prepare(`DELETE FROM shipsite_events WHERE occurred_at < datetime('now', '-90 days')`).run();
    }
  } catch (error) {
    console.error(`events-store-failed:${error?.message ?? "unknown"}`);
    return json(500, { error: "storage_failed" });
  }
  return json(200, { ok: true });
}
