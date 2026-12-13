// The site's payment routes (Waffo, the owner's merchant of record): a $3.99
// one-time unlock of the full MP3 download. The provider keys stay on the
// Worker (PAYMENT_* live, PAYMENT_TEST_* on the preview only); the page only
// ever sees /api/pay/plan's yes-or-no. The buyer is a guest: their token is
// the shipsite_buyer cookie set at the checkout return hop, restorable by
// email, so the entitlement survives without an account.
import { createWaffo } from "./waffo.mjs";

export const TIER = {
  id: "full-mp3",
  name: "Full birthday song MP3",
  amountUsd: 3.99,
};

const COOKIE = "shipsite_buyer";
const REF_RE = /^ref_[a-f0-9]{32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const json = (status, body, extraHeaders) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...(extraHeaders ?? {}),
    },
  });

function readCookie(request, name) {
  const header = request.headers.get("Cookie") ?? "";
  for (const part of header.split(";")) {
    const at = part.indexOf("=");
    if (at > -1 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return "";
}

const buyerCookie = (ref) =>
  `${COOKIE}=${ref}; Path=/; Max-Age=31536000; SameSite=Lax; Secure; HttpOnly`;

const randomRef = () => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `ref_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
};

const randomId = () => {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `ord_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
};

/** The buyer's ref, only when it maps to a paid order (the unlock check). */
export async function paidRef(env, request) {
  const ref = readCookie(request, COOKIE);
  if (!REF_RE.test(ref)) return null;
  try {
    const row = await env.DB.prepare(
      `SELECT ref FROM shipsite_pay_orders WHERE ref = ?1 AND status = 'paid' LIMIT 1`
    )
      .bind(ref)
      .first();
    return row?.ref ?? null;
  } catch {
    return null;
  }
}

async function insertOrder(env, ref, providerOrderId) {
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO shipsite_pay_orders (id, ref, tier, status, amount_usd, provider, provider_order_id, created_at, updated_at)
     VALUES (?1, ?2, ?3, 'pending', ?4, 'waffo', ?5, ?6, ?6)`
  )
    .bind(randomId(), ref, TIER.id, TIER.amountUsd, providerOrderId ?? null, now)
    .run();
}

async function findOrderByRef(env, ref) {
  if (!REF_RE.test(ref)) return null;
  try {
    return await env.DB.prepare(`SELECT id, ref, status FROM shipsite_pay_orders WHERE ref = ?1 LIMIT 1`)
      .bind(ref)
      .first();
  } catch {
    return null;
  }
}

/** GET /api/pay/status — keys and products (owner-accounts contract). */
export async function handlePayStatus(request, env) {
  const client = createWaffo(env);
  if (!client.keysBound) {
    return json(200, { keysBound: false, mode: client.mode, project: env.SHIPSITE_PROJECT_ID ?? "", products: {} });
  }
  let productId = null;
  try {
    productId = await client.findProductId(TIER);
  } catch (error) {
    console.error(`pay-status-lookup-failed:${error?.message ?? "unknown"}`);
  }
  return json(200, {
    keysBound: true,
    mode: client.mode,
    project: env.SHIPSITE_PROJECT_ID ?? "",
    products: productId ? { [TIER.id]: productId } : {},
  });
}

/** GET /api/pay/plan — what the page shows: paid, and whether checkout is on. */
export async function handlePayPlan(request, env) {
  const client = createWaffo(env);
  const ref = await paidRef(env, request);
  return json(200, {
    ok: true,
    keysBound: client.keysBound,
    paid: Boolean(ref),
    plan: ref ? TIER.id : null,
    plans: [{ id: TIER.id, name: TIER.name, amountUsd: TIER.amountUsd, period: "one_time" }],
  });
}

/** GET /api/pay/checkout?plan=full-mp3 — a browser hop to Waffo's hosted page. */
export async function handlePayCheckout(request, env) {
  const ua = request.headers.get("user-agent") ?? "";
  if (/bot|crawl|spider|slurp|headless/i.test(ua)) return json(403, { error: "crawlers_not_allowed" });
  const url = new URL(request.url);
  if (url.searchParams.get("plan") !== TIER.id) return json(404, { error: "unknown_plan" });
  const client = createWaffo(env);
  if (!client.keysBound) return json(503, { error: "keys_not_configured" });
  const accept = request.headers.get("accept") ?? "";
  if (!accept.includes("text/html")) {
    return json(400, { error: "use_browser", url: `/api/pay/checkout?plan=${TIER.id}` });
  }
  const ref = randomRef();
  try {
    await insertOrder(env, ref);
    const checkout = await client.createCheckout({
      tier: TIER,
      ref,
      metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID ?? "", shipsite_tier_id: TIER.id, shipsite_ref: ref },
      returnUrl: `${url.origin}/api/pay/return?ref=${ref}`,
    });
    if (!checkout?.url) return json(502, { error: "checkout_unavailable" });
    return new Response(null, {
      status: 302,
      headers: { Location: checkout.url, "Set-Cookie": buyerCookie(ref), "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(`pay-checkout-failed:${error?.message ?? "unknown"}`);
    return json(502, { error: "checkout_failed" });
  }
}

/** POST /api/pay/webhook — Waffo's purchase/refund events, handled once. */
export async function handlePayWebhook(request, env) {
  const client = createWaffo(env);
  let verified;
  try {
    verified = await client.verifyWebhook(request);
  } catch {
    verified = { valid: false };
  }
  if (!verified?.valid) return json(400, { error: "invalid_signature" });
  const event = verified.event ?? {};
  const eventId = String(event.id ?? event.event_id ?? "");
  const type = String(event.type ?? event.event ?? "");
  if (!eventId || !type) return json(400, { error: "invalid_event" });

  try {
    const inserted = await env.DB.prepare(
      `INSERT OR IGNORE INTO shipsite_pay_events (id, type, payload, occurred_at) VALUES (?1, ?2, ?3, ?4)`
    )
      .bind(eventId, type, JSON.stringify(event), new Date().toISOString())
      .run();
    if (!inserted.meta?.changes) return json(200, { ok: true, duplicate: true });

    const orderId = String(
      event?.order?.id ?? event?.order_id ?? event?.data?.order?.id ?? ""
    );
    const ref = String(
      event?.order?.metadata?.shipsite_ref ??
        event?.metadata?.shipsite_ref ??
        event?.data?.order?.metadata?.shipsite_ref ??
        ""
    );
    const email = String(event?.order?.customer?.email ?? event?.customer?.email ?? "");
    const amountUsd = Number(event?.order?.amount_usd ?? event?.amount_usd ?? NaN);

    if (/purchase|paid|completed/i.test(type)) {
      if (REF_RE.test(ref)) {
        await env.DB.prepare(
          `UPDATE shipsite_pay_orders SET status='paid', provider_order_id=?1, email=CASE WHEN ?2='' THEN email ELSE ?2 END, amount_usd=COALESCE(?3, amount_usd), updated_at=?4 WHERE ref=?5`
        ).bind(orderId || null, email, Number.isFinite(amountUsd) ? amountUsd : null, new Date().toISOString(), ref).run();
      } else if (orderId) {
        await env.DB.prepare(
          `UPDATE shipsite_pay_orders SET status='paid', email=CASE WHEN ?1='' THEN email ELSE ?1 END, updated_at=?2 WHERE provider_order_id=?3`
        ).bind(email, new Date().toISOString(), orderId).run();
      }
    } else if (/refund|revers/i.test(type)) {
      const key = ref && REF_RE.test(ref) ? "ref" : "provider_order_id";
      const value = key === "ref" ? ref : orderId;
      if (value) {
        await env.DB.prepare(
          `UPDATE shipsite_pay_orders SET status='refunded', updated_at=?1 WHERE ${key}=?2 AND status='paid'`
        ).bind(new Date().toISOString(), value).run();
      }
    }
    return json(200, { ok: true });
  } catch (error) {
    console.error(`pay-webhook-failed:${error?.message ?? "unknown"}`);
    return json(500, { error: "webhook_storage_failed" });
  }
}

/** GET /api/pay/return?ref=… — the provider's return hop: set the buyer
 * cookie and land back on the tool with ?checkout=success (P51: literal path). */
export async function handlePayReturn(request, env) {
  const url = new URL(request.url);
  const ref = url.searchParams.get("ref") ?? "";
  const order = await findOrderByRef(env, ref);
  const target = new URL("/", url.origin);
  if (order) {
    target.searchParams.set("checkout", "success");
    return new Response(null, {
      status: 302,
      headers: { Location: target.toString(), "Set-Cookie": buyerCookie(order.ref), "Cache-Control": "no-store" },
    });
  }
  return Response.redirect(target.toString(), 302);
}

/** POST /api/pay/restore — a guest buyer finds their unlock again by email. */
export async function handlePayRestore(request, env) {
  if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" });
  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { ok: false, error: "invalid_json" });
  }
  const email = String(body?.email ?? "").trim().slice(0, 200);
  if (!EMAIL_RE.test(email)) return json(400, { ok: false, error: "invalid_email" });
  try {
    const order = await env.DB.prepare(
      `SELECT ref FROM shipsite_pay_orders WHERE email = ?1 AND status = 'paid' ORDER BY created_at DESC LIMIT 1`
    )
      .bind(email.toLowerCase())
      .first();
    if (!order?.ref) return json(404, { ok: false, error: "purchase_not_found" });
    return json(200, { ok: true, paid: true, plan: TIER.id }, { "Set-Cookie": buyerCookie(order.ref) });
  } catch (error) {
    console.error(`pay-restore-failed:${error?.message ?? "unknown"}`);
    return json(500, { ok: false, error: "restore_failed" });
  }
}
