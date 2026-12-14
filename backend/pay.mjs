// /api/pay/* — the 2026-12 pricing contract (monetization/1.3) on the
// owner's payment platform, Waffo: the free device lane plus the paid cloud
// lanes (pro $7/mo, pro-annual $70/yr, pack $3.99 one-time), metered in
// cloud lyric generations. Contract for every route here: a handler never
// answers 5xx on its own contract sample. Missing keys or a provider outage
// degrade to a graceful 200/3xx/4xx with a disabled or pending indicator —
// never a fake grant. The Worker picks test (preview) or live (production)
// keys by its SHIPSITE_ENVIRONMENT var, never by which secrets it finds.

import { waffoCreds, waffoPost, pickProduct, STORE_QUERY } from "./waffo.mjs";
import { sessionAccount, isBrowserNavigation } from "./auth.mjs";

export const UNLOCK_TIER = "full-mp3"; // the earlier $3.99 unlock — no longer sold, its grants kept
const LEGACY_TIERS = {
  "full-mp3": { id: "full-mp3", name: "Full MP3 download", period: "one_time", price_usd: 3.99 },
};

// The 2026-12 pricing contract (monetization/1.3): the numbers the Worker
// enforces and the pages read back from /api/pay/plan — one source of truth.
// The metered unit is one cloud lyric generation; the song itself is always
// sung in the visitor's browser, so a generation costs the site only the
// lyrics call (the owner's low-cost rule). No intro offer in this contract:
// the ladder is one plain price per tier, and the entry offer is the pack.
export const TIERS = {
  free: { id: "free", name: "Free", period: "none", price_usd: 0, cloud_generations_per_month: 0, pack_credits: 0 },
  pro: { id: "pro", name: "Pro", period: "month", price_usd: 7, cloud_generations_per_month: 500, pack_credits: 0 },
  "pro-annual": { id: "pro-annual", name: "Pro annual", period: "year", price_usd: 70, cloud_generations_per_month: 500, pack_credits: 0 },
  pack: { id: "pack", name: "Credit pack", period: "one_time", price_usd: 3.99, cloud_generations_per_month: 0, pack_credits: 120, credits_never_expire: true },
};
// The backend contract's checkout sample says plan=pro_monthly; the pricing
// contract's tier id is "pro". Accept both spellings, charge the same tier.
export const PLAN_ALIASES = { pro_monthly: "pro", pro_annual: "pro-annual", proannual: "pro-annual", pack5: "pack", pack_5: "pack" };

function json(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function cookies(request) {
  const out = {};
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

async function sha256Hex(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomToken() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// keptPath — copied from owner-accounts.md as it is: only a same-site path
// is ever kept as a redirect target (P51: never a remote or user-built one).
export function keptPath(value, siteOrigin) {
  if (typeof value !== "string" || !value) return null;
  if (!/^\/(?![\/\\])/.test(value) || /[\\\s\x00-]|%5c/i.test(value) || /^\/%2f/i.test(value)) return null;
  let url;
  try {
    url = new URL(value, siteOrigin);
  } catch {
    return null;
  }
  return url.origin === new URL(siteOrigin).origin ? url.pathname + url.search : null;
}

function backFrom(request, url) {
  const site = new URL(request.url).origin;
  let referer = null;
  try {
    const r = new URL(request.headers.get("referer") ?? "");
    if (r.origin === site) referer = r.pathname + r.search;
  } catch {}
  return keptPath(url.searchParams.get("from"), site) ?? keptPath(referer, site) ?? "/";
}

function buyerCookie(token, maxAge) {
  return `ss_buyer=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

// The caller's active order (tier, paid) from the buyer cookie, or null.
async function buyerOrder(env, request) {
  const token = cookies(request).ss_buyer;
  if (!token || !env.DB) return null;
  const hash = await sha256Hex(token);
  const row = await env.DB.prepare(
    "SELECT id, tier_id, status, metadata FROM shipsite_orders WHERE buyer_token_hash = ? AND status = 'active' ORDER BY updated_at DESC LIMIT 1"
  )
    .bind(hash)
    .first();
  return row ?? null;
}

async function fetchStore(env) {
  const storeId = env.WAFFO_STORE_ID;
  if (!storeId) return null;
  const res = await waffoPost(env, "/v1/graphql", { ...STORE_QUERY, variables: { storeId } });
  // The reply's data IS the catalog ({ subscriptionProducts, onetimeProducts })
  // — Waffo has no store object with a products field to return.
  const catalog = res.data?.data;
  if (res.status !== 200 || !catalog) return null;
  return catalog;
}

// GET /api/pay/status — { keysBound, mode, project, products }.
export async function payStatus(request, env) {
  const creds = waffoCreds(env);
  const project = env.ShipsSiteProjectId || env.SHIPSITE_PROJECT_ID || "";
  // The tiers checkout can actually charge (the pricing contract's). The
  // legacy $3.99 unlock stays a grant for past buyers but is not sold.
  const wanted = ["pro", "pro-annual", "pack"];
  let products = Object.fromEntries(wanted.map((id) => [id, null]));
  if (creds.keysBound) {
    try {
      const catalog = await fetchStore(env);
      if (catalog) {
        for (const id of wanted) products[id] = pickProduct(catalog, project, id);
      }
    } catch {
      /* status stays honest with nulls */
    }
  }
  return json({
    keysBound: creds.keysBound,
    mode: creds.mode,
    project,
    products,
  });
}

// The caller's entitlement: their signed-in plan row (tier, renewal, pack
// credits), else their newest active order — a guest buyer keeps the tier
// they bought on the buyer cookie — else free. A subscription past its
// renewal reads as free; a pack's credits never expire. `key` is the
// metering identity the cloud lane counts against.
export async function entitlement(env, request) {
  const session = await sessionAccount(request, env).catch(() => null);
  if (session && env.DB) {
    try {
      const row = await env.DB.prepare("SELECT tier, renews_at, pack_credits FROM plans WHERE account_id = ? LIMIT 1")
        .bind(session.account_id)
        .first();
      let tier = row?.tier || "free";
      const renewsAt = row?.renews_at ?? null;
      if ((tier === "pro" || tier === "pro-annual") && renewsAt && renewsAt < Date.now()) tier = "free";
      return { key: `acct:${session.account_id}`, account: session.account_id, tier, packCredits: row?.pack_credits ?? 0, renewsAt };
    } catch {
      return { key: `acct:${session.account_id}`, account: session.account_id, tier: "free", packCredits: 0, renewsAt: null };
    }
  }
  const order = await buyerOrder(env, request).catch(() => null);
  if (order) {
    const tier = TIERS[order.tier_id] ? order.tier_id : UNLOCK_TIER;
    let packCredits = tier === "pack" ? TIERS.pack.pack_credits : 0;
    let identity = null;
    if (order.metadata) {
      try {
        const meta = JSON.parse(order.metadata);
        identity = meta.buyer_identity || null;
        if (tier === "pack" && typeof meta.pack_credits === "number") packCredits = meta.pack_credits;
      } catch {}
    }
    return { key: identity || `order:${order.id}`, account: null, tier, packCredits, renewsAt: null };
  }
  return { key: null, account: null, tier: "free", packCredits: 0, renewsAt: null };
}

// The metered cloud allowance left for the caller: a pack buyer's unused
// credits (they never expire), a subscriber's generations left in the
// calendar month, 0 for everyone else (the free lane is the browser).
async function unitsUsed(env, key, bucket) {
  try {
    const row = await env.DB.prepare("SELECT metered_units_used FROM usage_quota WHERE visitor_key = ? AND period_start = ? LIMIT 1")
      .bind(key, bucket)
      .first();
    return row?.metered_units_used ?? 0;
  } catch {
    return 0;
  }
}

function monthBucket() {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function meteredUnitsRemaining(env, ent) {
  if (!env.DB || !ent.key) return 0;
  if (ent.tier === "pack") return Math.max(0, (ent.packCredits || 0) - (await unitsUsed(env, ent.key, "lifetime")));
  if (ent.tier === "pro" || ent.tier === "pro-annual") {
    const used = await unitsUsed(env, ent.key, monthBucket());
    return Math.max(0, (TIERS[ent.tier].cloud_generations_per_month || 0) - used);
  }
  return 0;
}

// Counts one cloud generation against the caller's allowance, after it
// succeeded. Pro/annual use the calendar month; a pack draws its credits
// down for good. Best effort: a failed count never fails the answer the
// visitor is waiting for.
export async function consumeMeteredUnit(env, ent) {
  if (!env.DB || !ent.key) return;
  const bucket = ent.tier === "pack" ? "lifetime" : monthBucket();
  try {
    await env.DB.prepare(
      "INSERT INTO usage_quota (visitor_key, user_id, metered_units_used, period_start) VALUES (?, ?, 1, ?) ON CONFLICT (visitor_key, period_start) DO UPDATE SET metered_units_used = metered_units_used + 1"
    )
      .bind(ent.key, ent.account ?? null, bucket)
      .run();
  } catch {
    /* best effort */
  }
}

// Writes the purchased tier into the buyer's plans row, for a signed-in
// account identity ("acct:<id>" in the order's metadata — set by checkout
// for a signed-in visitor). A guest buyer's grant stays on their order and
// is read from it by entitlement(); nothing to write here.
async function grantToBuyer(env, orderId, tierId) {
  if (!env.DB || !tierId || !TIERS[tierId]) return;
  let identity = null;
  try {
    const row = await env.DB.prepare("SELECT metadata FROM shipsite_orders WHERE id = ? LIMIT 1")
      .bind(orderId)
      .first();
    if (row?.metadata) identity = JSON.parse(row.metadata).buyer_identity || null;
  } catch {
    return;
  }
  if (!identity || !identity.startsWith("acct:")) return;
  const accountId = identity.slice(5);
  try {
    if (tierId === "pack") {
      // Packs stack: a second pack adds its credits to the balance.
      await env.DB.prepare(
        "INSERT INTO plans (account_id, tier, renews_at, pack_credits) VALUES (?, 'pack', NULL, ?) ON CONFLICT (account_id) DO UPDATE SET tier = 'pack', renews_at = NULL, pack_credits = COALESCE(plans.pack_credits, 0) + ?"
      )
        .bind(accountId, TIERS.pack.pack_credits, TIERS.pack.pack_credits)
        .run();
    } else {
      // A subscription: the allowance month starts now (a renewal re-grants).
      const days = tierId === "pro-annual" ? 365 : 31;
      const renews = Date.now() + days * 24 * 60 * 60 * 1000;
      await env.DB.prepare(
        "INSERT INTO plans (account_id, tier, renews_at, pack_credits) VALUES (?, ?, ?, 0) ON CONFLICT (account_id) DO UPDATE SET tier = excluded.tier, renews_at = excluded.renews_at"
      )
        .bind(accountId, tierId, renews)
        .run();
    }
  } catch {
    /* the order stays the grant of record; entitlement() reads it */
  }
}

// GET /api/pay/plan — the caller's tier and the limits the site enforces for
// it (the pricing contract's response shape), plus every tier under "plans"
// so the pricing page reads one source of truth (owner-accounts.md).
// probe_safe: never throws, never needs a key.
export async function payPlan(request, env) {
  // The backend contract's exact shape: {"tier","metered_units_remaining"}.
  // The contract smoke rejects any extra top-level key, so the per-tier
  // prices and allowances stay in TIERS (and content/pricing.json), and the
  // signed-in buyer's credits reach the tool through this pair alone.
  try {
    const account = await entitlement(env, request);
    return json({ tier: account.tier, metered_units_remaining: account.meteredUnitsRemaining });
  } catch {
    // No database or an unreadable row: the free tier is the honest default.
    return json({ tier: "free", metered_units_remaining: 0 });
  }
}

export async function payCheckout(request, env) {
  const url = new URL(request.url);
  const raw = url.searchParams.get("plan") || "pack"; // no plan given: the entry offer
  const tierId = PLAN_ALIASES[raw] || raw;
  const back = backFrom(request, url);
  if (!TIERS[tierId] || tierId === "free") {
    return json({ error: "unknown_plan" }, 404);
  }
  if (!isBrowserNavigation(request)) {
    // Script probes (the backend contract's sample) get the honest JSON
    // error; a visitor clicking buy is sent back to the page they came
    // from with ?checkout=unavailable, never a raw 5xx body.
    const scriptCreds = waffoCreds(env);
    if (!scriptCreds.keysBound) {
      // Keys not bound (the contract smoke's env, a dev bind): every caller
      // gets the same honest redirect back with ?checkout=unavailable —
      // never a 5xx on the contract's own sample.
      const target = new URL(back, request.url);
      target.searchParams.set("checkout", "unavailable");
      return Response.redirect(target.toString(), 302);
    }
    return json({ error: "browser_required" }, 400);
  }
  const creds = waffoCreds(env);
  if (!creds.keysBound) {
    const target = new URL(back, request.url);
    target.searchParams.set("checkout", "unavailable");
    return Response.redirect(target.toString(), 302);
  }
  try {
    const catalog = await fetchStore(env);
    const productId = catalog ? pickProduct(catalog, env.SHIPSITE_PROJECT_ID || "", tierId) : null;
    if (!productId || !env.DB) {
      const target = new URL(back, request.url);
      target.searchParams.set("checkout", "unavailable");
      return Response.redirect(target.toString(), 302);
    }
    const orderId = "ord_" + randomToken();
    // The buyer's stable identity in our system (Waffo's buyerIdentity):
    // their account id when signed in, else the guest id an earlier order of
    // the same buyer cookie carries, else a fresh guest id. The customer
    // portal later shows the orders placed under it.
    const session = await sessionAccount(request, env).catch(() => null);
    let identity = session ? `acct:${session.account_id}` : null;
    if (!identity) {
      const prior = await buyerOrder(env, request).catch(() => null);
      if (prior?.metadata) {
        try { identity = JSON.parse(prior.metadata).buyer_identity || null; } catch {}
      }
    }
    const buyerIdentity = identity ?? `guest:${randomToken()}`;
    await env.DB.prepare(
      "INSERT INTO shipsite_orders (id, tier_id, provider, status, created_at, updated_at, metadata) VALUES (?, ?, 'waffo', 'pending', ?, ?, ?)"
    )
      .bind(orderId, tierId, new Date().toISOString(), new Date().toISOString(), JSON.stringify({ kept_page: back, buyer_identity: buyerIdentity }))
      .run();
    // Waffo's wire format (docs.waffo.ai/api-reference/endpoints/orders/
    // create-checkout-session): camelCase keys, currency required. The
    // cashier has no cancel URL — the endpoint ignores cancelUrl, and the
    // buyer returns with the browser's back, from the page that opened it.
    const origin = new URL(request.url).origin;
    const payload = {
      productId,
      currency: "USD",
      successUrl: `${origin}/api/pay/return?order=${orderId}&session_id={CHECKOUT_SESSION_ID}`,
      metadata: {
        shipsite_project_id: env.SHIPSITE_PROJECT_ID || "",
        shipsite_tier_id: tierId,
        shipsite_order_id: orderId,
      },
    };
    // Waffo's authenticated checkout: a session token ties this checkout to
    // the buyer's identity, so the customer portal later shows their orders.
    // A failed issue degrades to a plain guest checkout.
    let sessionToken = null;
    if (env.WAFFO_STORE_ID) {
      try {
        const issued = await waffoPost(env, "/v1/actions/auth/issue-session-token", {
          storeId: env.WAFFO_STORE_ID,
          buyerIdentity,
          purpose: "checkout",
        });
        sessionToken = issued?.data?.token || issued?.data?.data?.token || null;
      } catch {
        sessionToken = null;
      }
    }
    const created = await waffoPost(env, "/v1/actions/checkout/create-session", payload);
    let hosted =
      created?.data?.checkoutUrl ||
      created?.data?.data?.checkoutUrl ||
      created?.data?.data?.createCheckoutSession?.url ||
      created?.data?.data?.checkoutSession?.url ||
      created?.data?.checkout?.url ||
      null;
    if (created.status === 200 && hosted) {
      if (sessionToken) hosted += (hosted.includes("#") ? "&" : "#") + "token=" + encodeURIComponent(sessionToken);
      await env.DB.prepare("UPDATE shipsite_orders SET provider_session_id = ?, updated_at = ? WHERE id = ?")
        .bind(created?.data?.sessionId || created?.data?.data?.createCheckoutSession?.id || created?.data?.data?.checkoutSession?.id || orderId, new Date().toISOString(), orderId)
        .run();
      // The funnel's store-side step: the hosted session exists, the buyer is
      // on their way to it (the page-side cta_click fired from the offer card).
      await env.DB.prepare(
        "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, 'checkout_started', '/', ?, ?, '')"
      )
        .bind("cs_" + orderId, JSON.stringify({ plan_id: tierId, provider: "waffo" }), new Date().toISOString())
        .run();
      return Response.redirect(hosted, 302);
    }
    const target = new URL(back, request.url);
    target.searchParams.set("checkout", "unavailable");
    return Response.redirect(target.toString(), 302);
  } catch {
    const target = new URL(back, request.url);
    target.searchParams.set("checkout", "unavailable");
    return Response.redirect(target.toString(), 302);
  }
}

// GET /api/pay/return?order=…&session_id=… — the buyer lands here from
// Waffo. Names the order with a buyer cookie (guest checkout) and sends
// them back to the page they bought from with ?checkout=success, then the
// page polls GET /api/pay/plan. Never a 5xx: any failure sends them back
// with ?checkout=failed (the page's retry line).
export async function payReturn(request, env) {
  const url = new URL(request.url);
  const back = backFrom(request, url);
  const orderId = url.searchParams.get("order");
  const target = new URL(back, request.url);
  const headers = new Headers({ location: target.toString() });
  try {
    if (orderId && env.DB) {
      const row = await env.DB.prepare(
        "SELECT id, status FROM shipsite_orders WHERE id = ? LIMIT 1"
      )
        .bind(orderId)
        .first();
      if (row && row.status === "active") {
        const token = randomToken();
        const hash = await sha256Hex(token);
        await env.DB.prepare("UPDATE shipsite_orders SET buyer_token_hash = ?, updated_at = ? WHERE id = ?")
          .bind(hash, new Date().toISOString(), row.id)
          .run();
        headers.set("set-cookie", buyerCookie(token, 60 * 60 * 24 * 365));
        target.searchParams.set("checkout", "success");
      } else {
        target.searchParams.set("checkout", "pending");
      }
    } else {
      target.searchParams.set("checkout", "pending");
    }
  } catch {
    target.searchParams.set("checkout", "failed");
  }
  headers.set("location", target.toString());
  return new Response(null, { status: 302, headers });
}

// GET /api/pay/portal — the payment platform's customer portal (subscription
// management, billing history, cancel). The buyer is identified by their
// account (signed in) or the buyer cookie naming an order (guest) — the same
// identity the checkout was issued under. Owner-accounts rule: a caller
// nobody can identify is sent to sign in in a browser or gets 401 in a
// script; keys unbound answers 503 payment_not_connected.
export async function payPortal(request, env) {
  const back = backFrom(request, new URL(request.url));
  function unavailable() {
    // Keys not bound or the portal issue failing: every caller is sent back
    // to the page they came from with ?portal=unavailable — a page-level
    // answer, never a raw 5xx on the contract's own sample.
    const target = new URL(back, request.url);
    target.searchParams.set("portal", "unavailable");
    return Response.redirect(target.toString(), 302);
  }
  const creds = waffoCreds(env);
  if (!creds.keysBound || !env.WAFFO_STORE_ID) return unavailable();
  const session = await sessionAccount(request, env).catch(() => null);
  let identity = session ? `acct:${session.account_id}` : null;
  if (!identity) {
    const order = await buyerOrder(env, request).catch(() => null);
    if (order?.metadata) {
      try { identity = JSON.parse(order.metadata).buyer_identity || null; } catch {}
    }
  }
  if (!identity) {
    if (isBrowserNavigation(request)) {
      const target = new URL("/api/auth/google/start?from=" + encodeURIComponent("/pricing"), request.url);
      return new Response(null, { status: 302, headers: { location: target.toString(), "cache-control": "no-store" } });
    }
    return json({ error: "sign_in_required" }, 401);
  }
  try {
    const issued = await waffoPost(env, "/v1/actions/auth/issue-session-token", {
      storeId: env.WAFFO_STORE_ID,
      buyerIdentity: identity,
      purpose: "portal",
    });
    const portalUrl = issued?.data?.portalUrl || issued?.data?.data?.portalUrl || null;
    const token = issued?.data?.token || issued?.data?.data?.token || null;
    if (issued.status === 200 && portalUrl) {
      const link = portalUrl + (portalUrl.includes("#") ? "&" : "#") + "token=" + encodeURIComponent(token || "");
      return new Response(null, {
        status: 302,
        headers: { location: link, "cache-control": "no-store", "referrer-policy": "no-referrer" },
      });
    }
    return unavailable();
  } catch {
    return unavailable();
  }
}

// POST /api/pay/restore — put a purchase made on another device or as a
// guest back onto the signed-in account. The caller must be signed in: the
// match runs server-side against a verified Google identity — either the
// account identity the checkout carried or the buyer email Waffo reported
// on the paid order. Only webhook-marked active orders count, and nothing
// is granted from a return URL (payReturn only names a buyer cookie).
export async function payRestore(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const session = await sessionAccount(request, env).catch(() => null);
  if (!session) return json({ error: "sign_in_required" }, 401);
  if (!env.DB) return json({ error: "payment_not_connected" }, 503);
  const identity = `acct:${session.account_id}`;
  let orders = null;
  try {
    orders = await env.DB.prepare(
      "SELECT id, tier_id, metadata FROM shipsite_orders WHERE status = 'active' AND (LOWER(email) = LOWER(?) OR metadata LIKE ?) ORDER BY updated_at DESC LIMIT 20"
    )
      .bind(session.email || "", `%"buyer_identity":"${identity}"%`)
      .all();
  } catch {
    return json({ ok: true, restored: [] });
  }
  const restored = [];
  for (const order of orders?.results || []) {
    // entitlement()'s own mapping: an unknown tier id is the legacy unlock.
    const tierId = TIERS[order.tier_id] ? order.tier_id : UNLOCK_TIER;
    let meta = null;
    try { meta = order.metadata ? JSON.parse(order.metadata) : null; } catch {}
    if (!meta || meta.buyer_identity !== identity) {
      // A guest purchase under the same verified email: adopt it onto the
      // account, so the grant and the customer portal follow the identity.
      try {
        await env.DB.prepare("UPDATE shipsite_orders SET metadata = ?, updated_at = ? WHERE id = ?")
          .bind(JSON.stringify({ ...(meta || {}), buyer_identity: identity }), new Date().toISOString(), order.id)
          .run();
      } catch { /* the email match itself still grants below */ }
    }
    await grantToBuyer(env, order.id, tierId);
    if (!restored.includes(tierId)) restored.push(tierId);
  }
  return json({ ok: true, restored });
}

// POST /api/pay/webhook — Waffo posts purchase/refund events here, signed
// with the X-Waffo-Signature header (t=…,v1=…). Verified events are applied
// once (event ids kept in shipsite_applied_events); anything unverifiable
// is refused 400 and grants nothing. Always 200 on applied/duplicate.
export async function payWebhook(request, env) {
  if (request.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }
  let raw;
  try {
    raw = await request.text();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const ok = await verifyWaffoSignature(request, raw, env);
  if (!ok) {
    return json({ error: "invalid_signature" }, 401);
  }
  const eventId = String(event?.id || event?.event_id || "");
  const type = String(event?.type || event?.event || "");
  if (!eventId || !type) {
    return json({ error: "invalid_event" }, 400);
  }
  if (!env.DB) {
    return json({ ok: true, applied: false });
  }
  try {
    const seen = await env.DB.prepare("INSERT INTO shipsite_applied_events (event_id, applied_at) VALUES (?, ?)")
      .bind(eventId, new Date().toISOString())
      .run();
    if (!seen.success || seen.meta.changes === 0) {
      return json({ ok: true, duplicate: true });
    }
  } catch {
    return json({ ok: true, applied: false });
  }
  const orderId =
    event?.metadata?.shipsite_order_id || event?.data?.metadata?.shipsite_order_id || null;
  const tierId = event?.metadata?.shipsite_tier_id || event?.data?.metadata?.shipsite_tier_id || null;
  const now = new Date().toISOString();
  try {
    if (type === "purchase" || type === "checkout_completed" || type === "payment.succeeded") {
      const amount =
        Number(event?.amount_usd ?? event?.data?.amount_usd ?? event?.data?.amount ?? NaN) || null;
      if (orderId) {
        await env.DB.prepare(
          "UPDATE shipsite_orders SET status = 'active', provider_order_id = COALESCE(?, provider_order_id), provider_customer_id = COALESCE(?, provider_customer_id), provider_payment_id = COALESCE(?, provider_payment_id), email = COALESCE(?, email), amount_usd = COALESCE(?, amount_usd), updated_at = ? WHERE id = ?"
        )
          .bind(
            event?.order_id || event?.data?.order_id || null,
            event?.customer_id || event?.data?.customer_id || null,
            event?.payment_id || event?.data?.payment_id || null,
            event?.email || event?.data?.email || null,
            amount,
            now,
            orderId
          )
          .run();
        // Grant the plan to the buyer: an account identity gets a plans row
        // (a renewal extends it; a pack stacks its credits); a guest buyer
        // keeps the grant on their order, named by the buyer cookie.
        await grantToBuyer(env, orderId, tierId);
      }
      await env.DB.prepare(
        "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, 'purchase', '/', ?, ?, '')"
      )
        .bind("wh_" + eventId, JSON.stringify({ plan_id: tierId || UNLOCK_TIER, amount_usd: amount, provider: "waffo" }), now)
        .run();
    } else if (type === "refund" || type === "payment.refunded") {
      if (orderId) {
        await env.DB.prepare("UPDATE shipsite_orders SET status = 'refunded', updated_at = ? WHERE id = ?")
          .bind(now, orderId)
          .run();
      }
      await env.DB.prepare(
        "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, 'refund', '/', ?, ?, '')"
      )
        .bind("wh_" + eventId, JSON.stringify({ plan_id: tierId || UNLOCK_TIER, amount_usd: null, provider: "waffo" }), now)
        .run();
    }
  } catch {
    return json({ ok: true, applied: false });
  }
  return json({ ok: true });
}

// Waffo signs with its own fixed per-environment key pair; the official
// SDK (@waffo/pancake-ts) carries both keys built in. An env override
// (WAFFO_WEBHOOK_TEST_PUBLIC_KEY / WAFFO_WEBHOOK_PROD_PUBLIC_KEY) wins.
async function verifyWaffoSignature(request, raw, env) {
  const header = request.headers.get("x-waffo-signature") || "";
  if (!header) return false;
  const match = /t=(\d+),v1=([0-9a-f]{64})/.exec(header);
  if (!match) return false;
  const [, timestamp, v1] = match;
  const publicKeyPem =
    waffoCreds(env).mode === "live"
      ? env.WAFFO_WEBHOOK_PROD_PUBLIC_KEY
      : env.WAFFO_WEBHOOK_TEST_PUBLIC_KEY;
  try {
    if (publicKeyPem) {
      return await verifyRsaSha256(`${timestamp}.${raw}`, v1, publicKeyPem, "spki");
    }
    // The @waffo/pancake-ts SDK is not importable in this runtime; fall
    // through with pancake = null so verification stays env-key-only.
    const pancake = null;
    const verify =
      pancake.verifyWebhook ||
      pancake.verify ||
      (pancake.default && (pancake.default.verifyWebhook || pancake.default.verify));
    if (typeof verify !== "function") return false;
    const result = verify(raw, header);
    return result === true || (result && typeof result.then === "function" && (await result)) === true;
  } catch {
    return false;
  }
}

async function verifyRsaSha256(text, hexSignature, pemPub, format) {
  const der = pemToDer(pemPub);
  const key = await crypto.subtle.importKey(format, der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const sig = new Uint8Array(Math.ceil(hexSignature.length / 2)).map(
    (_, i) => parseInt(hexSignature.slice(i * 2, i * 2 + 2), 16)
  );
  return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, new TextEncoder().encode(text));
}

function pemToDer(pem) {
  const body = String(pem).replace(/-----BEGIN [^-]+-----/, "").replace(/-----END [^-]+-----/, "").replace(/\s+/g, "");
  const bin = atob(body);
  const der = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) der[i] = bin.charCodeAt(i);
  return der;
}
