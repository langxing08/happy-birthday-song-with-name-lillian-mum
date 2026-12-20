// 临时诊断用 WaffoStoresDebug — TEMPORARY DIAGNOSTIC endpoints only:
//   GET  /api/waffo-stores          lists the merchant's Waffo test stores
//   GET  /api/waffo-products        one store's onetime + subscription products
//   GET  /api/waffo-subscriptions   one store's buyer subscriptions (no PII)
//   POST /api/waffo-delete-store    soft-delete a whitelisted duplicate store
//   POST /api/waffo-create-product  create a product/price on a store (idempotent by lookupKey)
//   POST /api/waffo-update-product  set a test product active/inactive (docs' update-status action)
// Pure backend JSON the owner uses to diagnose and clean up the duplicate
// test stores and the checkout 403/product_not_found failures. No page links
// to any of them and they must be tightened or removed once the store
// diagnosis is closed. They read the TEST key pair explicitly (the same
// PAYMENT_TEST_MERCHANT_ID / PAYMENT_TEST_PRIVATE_KEY names the payment code
// binds to the preview Worker) and never return keys, the private key or
// signature material — store/product/subscription metadata only, and the
// subscription listing never returns buyer names or emails.

import { WAFFO_API, pemToDer, rsaSign, sha256Base64 } from "./waffo.mjs";

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

// One signed POST to /v1/graphql with the TEST pair, regardless of which
// environment this Worker runs in. Reuses the payment client's exact signing
// (Waffo docs: string to sign "POST\n/v1/graphql\n<timestamp>\n<digest>").
async function waffoTestGraphql(env, query, variables) {
  return waffoTestSigned(env, "/v1/graphql", { query, ...(variables ? { variables } : {}) });
}

// One signed POST to a Waffo REST action path with the TEST pair, same
// signing scheme ("POST\n<path>\n<timestamp>\n<digest>").
async function waffoTestSigned(env, path, payload) {
  const merchantId = env.PAYMENT_TEST_MERCHANT_ID;
  const privateKeyPem = env.PAYMENT_TEST_PRIVATE_KEY;
  if (!merchantId || !privateKeyPem) return { status: 0, data: null, unbound: true };
  const body = JSON.stringify(payload);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const digest = await sha256Base64(body);
  const signature = await rsaSign(`POST\n${path}\n${timestamp}\n${digest}`, privateKeyPem);
  const response = await fetch(`${WAFFO_API}${path}`, {
    method: "POST",
    headers: {
      "x-merchant-id": merchantId,
      "x-timestamp": timestamp,
      "x-signature": signature,
      "content-type": "application/json",
    },
    body,
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, data, unbound: false };
}

// Waffo stores metadata as a JSON string — parse before matching (same rule
// as backend/waffo.mjs metaOf).
function metaOf(p) {
  let meta = p?.metadata;
  if (typeof meta === "string") {
    try {
      meta = JSON.parse(meta);
    } catch {
      meta = {};
    }
  }
  return meta ?? {};
}

const ADMIN_TOKEN = "9f3c1b7a-4d2e-4f8a-b6c5-2e8d7a1c4f90";

// The destructive endpoints answer only to the owner's admin token, passed
// in the X-Admin-Token header. It is checked with a constant-time-ish
// comparison over equal-length encodings; a mismatch is 403, never a hint.
function adminTokenOk(request) {
  const given = request.headers.get("x-admin-token") ?? "";
  if (given.length !== ADMIN_TOKEN.length) return false;
  let diff = 0;
  for (let i = 0; i < ADMIN_TOKEN.length; i++) diff |= given.charCodeAt(i) ^ ADMIN_TOKEN.charCodeAt(i);
  return diff === 0;
}

// The five duplicate IISH test stores the owner may soft-delete — a hardcoded
// whitelist, nothing outside it is ever passed to Waffo.
const DELETE_WHITELIST = new Set([
  "STO_1cE9kXsoh435EQfLR76IgE",
  "STO_6ac6GWkZ2GL6ycqUNKUxas",
  "STO_7JKYm5i1LTnlvETsxeZE9n",
  "STO_5O4nauY2OPtYQ4RiXXobRI",
  "STO_4OpvvwnvaPn51AKMb5MsR2",
]);

const STORE_ID_RE = /^STO_[A-Za-z0-9]{10,40}$/;

function unbound() {
  // Test keys are bound to the preview Worker only — honest answer there
  // where they are missing, never a key hint or a partial listing.
  return json({ ok: false, error: "test_keys_unbound", note: "temporary diagnostic (WaffoStoresDebug)" }, 503);
}

// The spec's base body, exactly: {"query":"query { stores { id name status } }"}
const BASE_QUERY = "query { stores { id name status } }";
// Fields worth returning when the introspection says the type has them.
const WANTED_FIELDS = ["id", "name", "status", "createdAt", "slug", "environment"];

export async function waffoStoresDebug(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }
  const base = await waffoTestGraphql(env, BASE_QUERY);
  if (base.unbound) return unbound();
  const out = {
    ok: base.status === 200 && !base.data?.errors,
    note: "temporary diagnostic (WaffoStoresDebug) — lists the merchant's Waffo test stores; no keys are returned",
    status: base.status,
    stores: base.data?.data?.stores ?? null,
    errors: base.data?.errors ?? null,
  };
  if (out.ok) {
    // Introspection confirms which Store fields exist, so the extended
    // listing only asks for fields Waffo actually serves.
    const intro = await waffoTestGraphql(env, 'query { __type(name: "Store") { fields { name } } }');
    const introspected = (intro.data?.data?.__type?.fields ?? []).map((f) => f.name);
    out.storeFields = introspected.length ? introspected : null;
    const fields = WANTED_FIELDS.filter((f) => introspected.includes(f));
    if (fields.length > 3) {
      const extended = await waffoTestGraphql(env, `query { stores { ${fields.join(" ")} } }`);
      if (extended.status === 200 && extended.data?.data?.stores && !extended.data?.errors) {
        out.stores = extended.data.data.stores;
      }
    }
  }
  return json(out);
}

// GET /api/waffo-products?storeId=STO_xxx — one store's product catalog:
// onetimeProducts and subscriptionProducts with id, name, status, prices
// (amount/currency/billing period) and metadata. Metadata only; no keys.
export async function waffoProductsDebug(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }
  const storeId = new URL(request.url).searchParams.get("storeId") ?? "";
  if (!STORE_ID_RE.test(storeId)) return json({ ok: false, error: "bad_store_id" }, 400);
  const res = await waffoTestGraphql(
    env,
    `query($storeId: String!) {
      onetimeProducts(storeId: $storeId) {
        id name status prices { currency priceInfo { amount } } metadata
      }
      subscriptionProducts(storeId: $storeId) {
        id name status billingPeriod prices { currency priceInfo { amount } } metadata createdAt
      }
    }`,
    { storeId }
  );
  if (res.unbound) return unbound();
  const d = res.data?.data;
  // Metadata arrives as a JSON string — parse it so the answer reads as
  // metadata, and keep the pricing fields verbatim.
  const shape = (list) =>
    (Array.isArray(list) ? list : []).map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      ...(p.billingPeriod !== undefined ? { billingPeriod: p.billingPeriod } : {}),
      ...(p.createdAt !== undefined ? { createdAt: p.createdAt } : {}),
      prices: p.prices ?? null,
      metadata: metaOf(p),
    }));
  return json({
    ok: res.status === 200 && !res.data?.errors,
    note: "temporary diagnostic (WaffoStoresDebug) — one store's Waffo test products; metadata only, no keys",
    storeId,
    status: res.status,
    onetimeProducts: d ? shape(d.onetimeProducts) : null,
    subscriptionProducts: d ? shape(d.subscriptionProducts) : null,
    errors: res.data?.errors ?? null,
  });
}

// GET /api/waffo-subscriptions?storeId=STO_xxx — the store's buyer
// subscriptions: id, status, price amount, createdAt. Buyer names, emails
// and every other personal field are never requested or returned.
export async function waffoSubscriptionsDebug(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }
  const storeId = new URL(request.url).searchParams.get("storeId") ?? "";
  if (!STORE_ID_RE.test(storeId)) return json({ ok: false, error: "bad_store_id" }, 400);
  // Ask introspection which SubscriptionOrder fields exist, then request only
  // the non-personal ones actually served (priceSnapshot/prices for amounts).
  const intro = await waffoTestGraphql(env, 'query { __type(name: "SubscriptionOrder") { fields { name } } }');
  if (intro.unbound) return unbound();
  const have = new Set((intro.data?.data?.__type?.fields ?? []).map((f) => f.name));
  const scalarFields = ["id", "status", "billingPeriod", "createdAt"].filter((f) => have.has(f));
  const amountFields = [];
  // The amount lives one level down: SubscriptionPriceSnapshot.regularPhase
  // (introspected live: subtotal/taxAmount/total/listTotal on the phase).
  // Only the phase's currency and totals are requested — never a buyer field.
  if (have.has("priceSnapshot")) {
    const snapIntro = await waffoTestGraphql(
      env,
      'query { __type(name: "SubscriptionPriceSnapshot") { fields { name } } }'
    );
    const snapFields = new Set((snapIntro.data?.data?.__type?.fields ?? []).map((f) => f.name));
    if (snapFields.has("regularPhase")) {
      amountFields.push("priceSnapshot { currency regularPhase { subtotal total } }");
    } else if (snapFields.has("currency")) {
      amountFields.push("priceSnapshot { currency }");
    }
  }
  if (have.has("currency")) amountFields.push("currency");
  if (!scalarFields.includes("id")) {
    return json({ ok: false, error: "introspection_failed", errors: intro.data?.errors ?? null }, 502);
  }
  const selection = [...scalarFields, ...amountFields].join(" ");
  const query = `query($storeId: String!) { subscriptionOrders(storeId: $storeId, limit: 100) { ${selection} } }`;
  let res = await waffoTestGraphql(env, query, { storeId });
  // Some schemas take the store via filter only — retry that shape once
  // before giving an honest error.
  if (res.data?.errors && JSON.stringify(res.data.errors).includes("storeId")) {
    res = await waffoTestGraphql(
      env,
      `query($storeId: String!) { subscriptionOrders(filter: { storeId: { eq: $storeId } }, limit: 100) { ${selection} } }`,
      { storeId }
    );
  }
  const rows = Array.isArray(res.data?.data?.subscriptionOrders) ? res.data.data.subscriptionOrders : null;
  return json({
    ok: res.status === 200 && !res.data?.errors,
    note: "temporary diagnostic (WaffoStoresDebug) — a store's Waffo test subscriptions; id/status/price/createdAt only, no buyer personal data",
    storeId,
    status: res.status,
    count: rows ? rows.length : null,
    subscriptions: rows,
    errors: res.data?.errors ?? null,
  });
}

// POST /api/waffo-delete-store  body {storeId} — soft-delete (the Waffo
// stores/delete-store action) one of the five whitelisted duplicate stores.
// Wrong or missing X-Admin-Token → 403; any store outside the whitelist → 403.
export async function waffoDeleteStoreDebug(request, env) {
  if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  if (!adminTokenOk(request)) {
    return json({ ok: false, error: "admin_token_required", note: "temporary diagnostic (WaffoStoresDebug)" }, 403);
  }
  let body = null;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const storeId = String(body?.storeId ?? "");
  if (!DELETE_WHITELIST.has(storeId)) {
    return json({ ok: false, error: "store_not_in_whitelist" }, 403);
  }
  const res = await waffoTestSigned(env, "/v1/actions/store/delete-store", { id: storeId });
  if (res.unbound) return unbound();
  return json({
    ok: res.status === 200 && !res.data?.errors,
    note: "temporary diagnostic (WaffoStoresDebug) — soft-deleted a whitelisted duplicate Waffo test store; no keys are returned",
    storeId,
    status: res.status,
    store: res.data?.data?.store ?? null,
    errors: res.data?.errors ?? null,
  });
}

// POST /api/waffo-create-product — create a product + price on a store via
// the Waffo onetime-products / subscription-products create actions.
// Body: {storeId, lookupKey, name, kind, amountUsd, interval, introPriceUsd}
//   kind      "onetime" | "subscription"
//   interval  "month" | "year" — required when kind is "subscription"
//   introPriceUsd  optional first-period price (subscription: trialAmount)
// Idempotent: the store's existing products are listed first and any one
// whose metadata already carries the lookupKey short-circuits the call with
// skipped:true, so a retry never doubles a product.
export async function waffoCreateProductDebug(request, env) {
  if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  if (!adminTokenOk(request)) {
    return json({ ok: false, error: "admin_token_required", note: "temporary diagnostic (WaffoStoresDebug)" }, 403);
  }
  let body = null;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const storeId = String(body?.storeId ?? "");
  const lookupKey = String(body?.lookupKey ?? "").trim();
  const name = String(body?.name ?? "").trim();
  const kind = String(body?.kind ?? "").toLowerCase();
  const amountUsd = Number(body?.amountUsd);
  const interval = body?.interval == null ? null : String(body.interval).toLowerCase();
  const introPriceUsd = body?.introPriceUsd == null ? null : Number(body.introPriceUsd);
  if (!STORE_ID_RE.test(storeId)) return json({ ok: false, error: "bad_store_id" }, 400);
  if (!lookupKey || !name) return json({ ok: false, error: "missing_lookup_key_or_name" }, 400);
  if (kind !== "onetime" && kind !== "subscription") return json({ ok: false, error: "bad_kind" }, 400);
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) return json({ ok: false, error: "bad_amount_usd" }, 400);
  if (kind === "subscription" && interval !== "month" && interval !== "year") {
    return json({ ok: false, error: "bad_interval" }, 400);
  }
  if (introPriceUsd !== null && (!Number.isFinite(introPriceUsd) || introPriceUsd < 0)) {
    return json({ ok: false, error: "bad_intro_price_usd" }, 400);
  }

  // Idempotency probe: list the store's existing products and match on the
  // parsed metadata's lookupKey (Waffo stores metadata as a JSON string).
  const existing = await waffoTestGraphql(
    env,
    `query($storeId: String!) {
      onetimeProducts(storeId: $storeId) { id status metadata }
      subscriptionProducts(storeId: $storeId) { id status metadata }
    }`,
    { storeId }
  );
  if (existing.unbound) return unbound();
  if (existing.data?.errors) {
    return json({ ok: false, error: "lookup_failed", errors: existing.data.errors }, 502);
  }
  const d = existing.data?.data ?? {};
  const clash = [
    ...(Array.isArray(d.onetimeProducts) ? d.onetimeProducts : []).map((p) => ({ p, kind: "onetime" })),
    ...(Array.isArray(d.subscriptionProducts) ? d.subscriptionProducts : []).map((p) => ({ p, kind: "subscription" })),
  ].find((e) => metaOf(e.p)?.lookupKey === lookupKey);
  if (clash) {
    return json({
      ok: true,
      skipped: true,
      note: "temporary diagnostic (WaffoStoresDebug) — a product with this lookupKey already exists on the store; nothing created",
      storeId,
      lookupKey,
      existing: { id: clash.p.id, kind: clash.kind, status: clash.p.status },
    });
  }

  // Build the Waffo price block. Amounts are strings with two decimals; the
  // docs' tax category for digital SaaS goods is "saas", tax not included.
  const usd = (n) => ({ amount: n.toFixed(2), taxIncluded: false, taxCategory: "saas" });
  const prices = { USD: usd(amountUsd) };
  const metadata = { lookupKey };
  let path;
  const payload = { storeId, name, prices, metadata };
  if (kind === "onetime") {
    path = "/v1/actions/onetime-product/create-product";
  } else {
    path = "/v1/actions/subscription-product/create-product";
    payload.billingPeriod = interval === "month" ? "monthly" : "yearly";
    // A first-period intro price is Waffo's trial amount, charged once at
    // checkout before the regular price takes over.
    if (introPriceUsd !== null) payload.trialAmount = { USD: usd(introPriceUsd) };
  }
  const res = await waffoTestSigned(env, path, payload);
  if (res.unbound) return unbound();
  const created = res.data?.data;
  return json({
    ok: res.status === 200 && !res.data?.errors,
    skipped: false,
    note: "temporary diagnostic (WaffoStoresDebug) — created a Waffo test product/price; metadata carries the lookupKey; no keys are returned",
    storeId,
    lookupKey,
    kind,
    status: res.status,
    product:
      created && typeof created === "object"
        ? Object.fromEntries(
            Object.entries(created)
              .slice(0, 1)
              .map(([k, v]) => [
                k,
                v && typeof v === "object"
                  ? {
                      id: v.id,
                      name: v.name,
                      status: v.status,
                      billingPeriod: v.billingPeriod,
                      prices: v.prices ?? null,
                      metadata: metaOf(v),
                    }
                  : v,
              ])
          )
        : null,
    errors: res.data?.errors ?? null,
  });
}

// POST /api/waffo-update-product — body {productId, status}. Sets a Waffo
// test product active/inactive through the docs' product update-status REST
// action (/v1/actions/{onetime,subscription}-product/update-status) and
// returns the updated product metadata — never any key material. Same
// admin-token gate and test-key-only rules as the other diagnostic actions.
const PRODUCT_ID_RE = /^PROD_[A-Za-z0-9]{10,40}$/;

export async function waffoUpdateProductDebug(request, env) {
  if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  if (!adminTokenOk(request)) {
    return json({ ok: false, error: "admin_token_required", note: "temporary diagnostic (WaffoStoresDebug)" }, 403);
  }
  let body = null;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const productId = String(body?.productId ?? "");
  const status = String(body?.status ?? "");
  if (!PRODUCT_ID_RE.test(productId)) return json({ ok: false, error: "bad_product_id" }, 400);
  if (status !== "active" && status !== "inactive") {
    return json({ ok: false, error: "bad_status", note: "status must be 'active' or 'inactive'" }, 400);
  }

  // The docs' update-status action is per product type and the body names no
  // kind, so try onetime first and subscription when Waffo reports the
  // product not found on that type. Neither call is retried on failure —
  // the docs: never retry 4xx.
  const payload = { id: productId, status };
  let res = await waffoTestSigned(env, "/v1/actions/onetime-product/update-status", payload);
  if (res.unbound) return unbound();
  let kind = "onetime";
  const notFound = (r) => r.status === 404 || JSON.stringify(r.data ?? {}).includes("not found");
  if (notFound(res)) {
    res = await waffoTestSigned(env, "/v1/actions/subscription-product/update-status", payload);
    if (res.unbound) return unbound();
    kind = "subscription";
  }
  const product = res.data?.data?.product;
  return json({
    ok: res.status === 200 && !!product && !res.data?.errors,
    note: "temporary diagnostic (WaffoStoresDebug) — product status updated via the Waffo update-status action; metadata only, no keys are returned",
    productId,
    kind,
    requestedStatus: status,
    httpStatus: res.status,
    product:
      product && typeof product === "object"
        ? {
            id: product.id,
            storeId: product.storeId ?? null,
            name: product.name ?? null,
            description: product.description ?? null,
            status: product.status ?? null,
            billingPeriod: product.billingPeriod ?? null,
            prices: product.prices ?? null,
            metadata: metaOf(product),
            createdAt: product.createdAt ?? null,
            updatedAt: product.updatedAt ?? null,
          }
        : null,
    errors: res.data?.errors ?? null,
  });
}
