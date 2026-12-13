// The $3.99 "Unlock full MP3 download" tier, sold on the owner's Waffo
// account (offer B: free sung preview, paid download). The Worker picks its
// keys by the environment it runs in (WAFFO_MODE in wrangler.toml), never by
// which secrets it happens to find: the preview charges with PAYMENT_TEST_*,
// production with the live PAYMENT_*. One store for this site only
// (WAFFO_STORE_ID), one product per tier, tagged with the project id.
import { verifyWebhook } from "@waffo/pancake-ts";
import { createHash, createSign, randomBytes } from "node:crypto";

const WAFFO_BASE = "https://api.waffo.ai";
const CHECKOUT_PATH = "/v1/actions/checkout/create-session";
const TIERS = {
  "full-mp3": { label: "Full MP3 download", amountUsd: 3.99, currency: "USD" },
};
// offer / variant / moment: the page kit's campaign query names. Values are
// validated below before they ever reach the provider's metadata.
const MOMENTS = new Set(["wait", "limit", "result", "export", "return", "page"]);

function hex(n) { return randomBytes(n).toString("hex"); }
function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

function payConfig(env) {
  const mode = String(env?.WAFFO_MODE ?? "").trim().toLowerCase();
  if (mode !== "test" && mode !== "live") return { ok: false, reason: "mode_missing" };
  const merchantId = String((mode === "live" ? env?.PAYMENT_MERCHANT_ID : env?.PAYMENT_TEST_MERCHANT_ID) ?? "").trim();
  const privateKey = String((mode === "live" ? env?.PAYMENT_PRIVATE_KEY : env?.PAYMENT_TEST_PRIVATE_KEY) ?? "").trim();
  const storeId = String(env?.WAFFO_STORE_ID ?? "").trim();
  const projectId = String(env?.SHIPSITE_PROJECT_ID ?? "").trim();
  if (!merchantId || !privateKey || !storeId || !projectId) return { ok: false, reason: "payments_not_configured" };
  const products = {};
  for (const [tier, tierConfig] of Object.entries(TIERS)) {
    const productId = String(env?.[`WAFFO_PRODUCT_${tier.toUpperCase().replace(/-/g, "_")}`] ?? "").trim();
    if (productId) products[tier] = productId;
  }
  return { ok: true, mode, merchantId, privateKey, storeId, projectId, products };
}

// GET /api/pay/status — what checkout would charge with in this environment.
export async function payStatus(env) {
  const config = payConfig(env);
  if (!config.ok) return json(503, { keysBound: false, mode: null, project: String(env?.SHIPSITE_PROJECT_ID ?? ""), products: {}, error: config.reason });
  return json(200, { keysBound: true, mode: config.mode, project: config.projectId, products: config.products });
}

// RSA-SHA256 over `POST\n<path>\n<timestamp>\n<sha256base64(body)>`, exactly
// the provider's own signing scheme (X-Merchant-Id / X-Timestamp / X-Signature).
function signRequest(method, path, timestamp, body, privateKey) {
  const bodyHash = createHash("sha256").update(body).digest("base64");
  const sign = createSign("sha256");
  sign.update(`${method}\n${path}\n${timestamp}\n${bodyHash}`);
  return sign.sign(privateKey, "base64");
}

async function recordEvent(env, name, path, props) {
  if (!env?.DB) return;
  try {
    await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(`evs_${hex(8)}`, name, path, JSON.stringify(props ?? {}), new Date().toISOString(), "")
      .run();
  } catch (error) {
    console.warn(`pay-event-write-failed:${name}: ${error?.message ?? error}`);
  }
}

// GET /api/pay/checkout?plan=full-mp3 — a browser buy click lands on the
// provider's hosted checkout; a script gets the URL as JSON. Campaign query
// values ride along as provider metadata after pattern validation.
export async function payCheckout(request, env) {
  const url = new URL(request.url);
  const plan = url.searchParams.get("plan") ?? "";
  const tier = TIERS[plan];
  if (!tier) return json(404, { error: "unknown_plan" });
  const config = payConfig(env);
  if (!config.ok) return json(503, { error: config.reason });
  const productId = config.products[plan];
  if (!productId) return json(503, { error: "product_missing" });

  const validate = (value, pattern) => (pattern.test(value) ? value : "");
  const metadata = {
    shipsite_project_id: config.projectId,
    shipsite_tier_id: plan,
    shipsite_plan: plan,
    shipsite_ref: validate(url.searchParams.get("sfr") ?? "", /^[0-9a-f]{16}$/),
    shipsite_offer: validate(url.searchParams.get("offer") ?? "", /^[a-z0-9][a-z0-9_.-]{0,39}$/),
    shipsite_variant: validate(url.searchParams.get("variant") ?? "", /^[a-z0-9][a-z0-9_.-]{0,39}$/),
    shipsite_moment: MOMENTS.has(url.searchParams.get("moment") ?? "") ? url.searchParams.get("moment") : "",
  };
  const body = JSON.stringify({
    productId,
    currency: tier.currency,
    storeId: config.storeId,
    successUrl: `${url.origin}/api/pay/return`,
    metadata: Object.fromEntries(Object.entries(metadata).filter(([, v]) => v !== "")),
  });
  const timestamp = String(Date.now());
  let response;
  try {
    response = await fetch(`${WAFFO_BASE}${CHECKOUT_PATH}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Merchant-Id": config.merchantId,
        "X-Timestamp": timestamp,
        "X-Signature": signRequest("POST", CHECKOUT_PATH, timestamp, body, config.privateKey),
      },
      body,
    });
  } catch (error) {
    return json(502, { error: "checkout_failed" });
  }
  let envelope;
  try { envelope = await response.json(); } catch { return json(502, { error: "checkout_failed" }); }
  const session = envelope?.data ?? envelope;
  const checkoutUrl = session?.checkoutUrl ?? session?.url;
  if (!response.ok || !checkoutUrl) {
    console.warn(`pay-checkout-refused: ${response.status} ${JSON.stringify(envelope?.errors ?? envelope).slice(0, 300)}`);
    return json(502, { error: "checkout_failed" });
  }
  await recordEvent(env, "checkout_started", "/api/pay/checkout", { plan, amount_usd: tier.amountUsd, test: config.mode === "test" });
  const wantsPage = (request.headers.get("Accept") ?? "").includes("text/html") && !request.headers.has("X-Requested-With");
  if (wantsPage) return new Response(null, { status: 302, headers: { Location: checkoutUrl, "Cache-Control": "no-store" } });
  return json(200, { url: checkoutUrl, sessionId: session?.sessionId ?? session?.id ?? null });
}

// GET /api/pay/return — back from the provider's hosted checkout. Remembers
// this browser's purchase (the session id doubles as the provider order id),
// then sends the visitor to the tool with a literal redirect.
export async function payReturn(request, env) {
  const url = new URL(request.url);
  const sessionId = (url.searchParams.get("sessionId") ?? url.searchParams.get("session") ?? "").slice(0, 80);
  const headers = new Headers({ Location: "/", "Cache-Control": "no-store" });
  if (sessionId && /^[A-Za-z0-9_.:-]{1,80}$/.test(sessionId)) {
    headers.set("Set-Cookie", `shipline_buyer=${sessionId}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`);
  }
  return new Response(null, { status: 307, headers });
}

// GET /api/pay/plan — what this browser has bought (or not).
export async function payPlan(request, env) {
  const cookie = request.headers.get("Cookie") ?? "";
  const sid = /(?:^|;\s*)shipline_buyer=([A-Za-z0-9_.:-]{1,80})/.exec(cookie)?.[1] ?? "";
  const plans = Object.fromEntries(Object.entries(TIERS).map(([tier, config]) => [tier, { label: config.label, priceUsd: config.amountUsd }]));
  if (!sid || !env?.DB) return json(200, { paid: false, plan: null, plans });
  try {
    const row = await env.DB.prepare("SELECT tier_id FROM shipsite_orders WHERE provider = 'waffo' AND provider_order_id = ? AND status = 'paid' LIMIT 1")
      .bind(sid).first();
    if (!row) return json(200, { paid: false, plan: null, plans });
    return json(200, { paid: true, plan: row.tier_id, plans });
  } catch (error) {
    return json(200, { paid: false, plan: null, plans });
  }
}

// POST /api/pay/webhook — the provider's receipt. Verified against the
// provider's own signing key (Waffo publishes per-environment public keys;
// verifyWebhook picks them by environment, never by which key we hold).
export async function payWebhook(request, env) {
  const config = payConfig(env);
  if (!config.ok) return json(503, { error: config.reason });
  const payload = await request.text();
  const signature = request.headers.get("X-Waffo-Signature") ?? request.headers.get("x-waffo-signature") ?? "";
  let event;
  try {
    event = verifyWebhook(payload, signature, { environment: config.mode === "live" ? "prod" : "test" });
  } catch (error) {
    return json(400, { error: "invalid_signature" });
  }
  const type = String(event?.type ?? event?.eventType ?? "");
  const data = event?.data ?? {};
  const sessionId = String(data.sessionId ?? data.id ?? event?.id ?? "");
  const tierId = String(data.metadata?.shipsite_tier_id ?? data.metadata?.plan ?? "");
  if (!TIERS[tierId]) return json(200, { ok: true, ignored: true });

  if (type.includes("refund")) {
    if (env?.DB && sessionId) {
      try {
        await env.DB.prepare("UPDATE shipsite_entitlements SET revoked_at = ? WHERE tier_id = ? AND order_id IN (SELECT id FROM shipsite_orders WHERE provider = 'waffo' AND provider_order_id = ?)")
          .bind(new Date().toISOString(), tierId, sessionId).run();
        await env.DB.prepare("UPDATE shipsite_orders SET status = 'refunded' WHERE provider = 'waffo' AND provider_order_id = ?").bind(sessionId).run();
      } catch (error) {
        console.warn(`pay-refund-write-failed: ${error?.message ?? error}`);
      }
    }
    return json(200, { ok: true });
  }
  if (!type.includes("completed") && !type.includes("paid")) return json(200, { ok: true, ignored: true });

  const amountUsd = Number(data.amountUsd ?? data.amount ?? TIERS[tierId].amountUsd) || TIERS[tierId].amountUsd;
  const email = String(data.customer?.email ?? data.email ?? "").slice(0, 200);
  const customer = String(data.customer?.id ?? data.customerId ?? "").slice(0, 120);
  const payment = String(data.payment?.id ?? data.paymentId ?? "").slice(0, 120);
  if (env?.DB && sessionId) {
    try {
      const existing = await env.DB.prepare("SELECT id FROM shipsite_orders WHERE provider = 'waffo' AND provider_order_id = ? LIMIT 1").bind(sessionId).first();
      let orderId = existing?.id;
      if (!orderId) {
        orderId = `ord_${hex(8)}`;
        await env.DB.prepare("INSERT INTO shipsite_orders (id, provider, provider_order_id, provider_customer_id, provider_payment_id, tier_id, status, amount_usd, email, payload, created_at) VALUES (?, 'waffo', ?, ?, ?, ?, 'paid', ?, ?, ?, ?)")
          .bind(orderId, sessionId, customer, payment, tierId, amountUsd, email, payload.slice(0, 20000), new Date().toISOString()).run();
        if (email) {
          await env.DB.prepare("INSERT INTO shipsite_entitlements (id, email, tier_id, project_id, order_id, granted_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (email, tier_id, project_id) DO NOTHING")
            .bind(`ent_${hex(8)}`, email, tierId, config.projectId, orderId, new Date().toISOString()).run();
        }
      }
      await recordEvent(env, "checkout_completed", "/api/pay/checkout", { plan: tierId, amount_usd: amountUsd, test: config.mode === "test" });
      await recordEvent(env, "purchase", "/api/pay/checkout", { plan: tierId, amount_usd: amountUsd, test: config.mode === "test" });
    } catch (error) {
      console.warn(`pay-order-write-failed: ${error?.message ?? error}`);
    }
  }
  return json(200, { ok: true });
}
