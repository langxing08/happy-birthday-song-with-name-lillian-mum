// Owner diagnostics: Waffo store sync + audit across BOTH payment
// environments from one endpoint (owner request 2026-12-20: 测试与正式两个环境
// 都要查，多余的商品删除（站长已明确授权），缺失的商品创建).
//
// GET  /api/waffo-sync           audit only — no writes. Reads both
//                                environments, reports the final table.
// POST /api/waffo-sync           apply — deletes stale products, archives any
//                                with orders, creates/activates missing
//                                baseline products, publishes test→live, then
//                                reports the same table.
//
// Both are gated by the same X-Admin-Token the other Waffo diagnostics use.
// The endpoint signs with each environment's own key pair (test =
// PAYMENT_TEST_*, live = PAYMENT_*); Waffo keys are environment-bound, so the
// pair decides the environment, never a header. It never returns key
// material, buyer personal data or signature strings — product/store
// metadata only, and errors verbatim as Waffo sent them.
//
// Baseline (fixed by the approved pricing; prices are never changed here):
//   song-1    "One custom song"     $6.00
//   song-3    "Three custom songs"  $12.00
// all one-time, USD, metadata shipsite_project_id=<this project> +
// shipsite_tier_id=<tier>, so GET /api/pay/status and checkout resolve them.
// Products tagged with another shipsite_project_id are never touched.

import { WAFFO_API, pemToDer, rsaSign, sha256Base64 } from "./waffo.mjs";

// Audit catalog: same selection as the payment client's STORE_QUERY_FULL plus
// `name`, so the owner's env×product×status table shows human names.
const STORE_QUERY_AUDIT = {
  query:
    "query StoreCatalogAudit($storeId: String!) { subscriptionProducts(storeId: $storeId) { id name status prices { currency priceInfo { amount } } metadata } onetimeProducts(storeId: $storeId) { id name status prices { currency priceInfo { amount } } metadata } }",
};

const ADMIN_TOKEN = "9f3c1b7a-4d2e-4f8a-b6c5-2e8d7a1c4f90";

// The 2026-12-29/30 pricing contract (read_plan("pricing.md")): one one-time
// tier and one subscription tier. kind picks the Waffo product surface
// (onetime-product vs subscription-product actions); billingPeriod is only
// read for kind "subscription" ("monthly" | "yearly").
const BASELINE_TIERS = [
  { tier: "birthday-pass", name: "Birthday Pass — one full personalized song", amount: "6.99", kind: "onetime" },
  { tier: "pro", name: "Pro — personalized birthday songs, monthly", amount: "4.99", kind: "subscription", billingPeriod: "monthly" },
];

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function adminTokenOk(request) {
  const given = request.headers.get("x-admin-token") ?? "";
  if (given.length !== ADMIN_TOKEN.length) return false;
  let diff = 0;
  for (let i = 0; i < ADMIN_TOKEN.length; i++) diff |= given.charCodeAt(i) ^ ADMIN_TOKEN.charCodeAt(i);
  return diff === 0;
}

function credsFor(env, mode) {
  const merchantId = mode === "live" ? env.PAYMENT_MERCHANT_ID : env.PAYMENT_TEST_MERCHANT_ID;
  const privateKeyPem = mode === "live" ? env.PAYMENT_PRIVATE_KEY : env.PAYMENT_TEST_PRIVATE_KEY;
  return { mode, merchantId, privateKeyPem, keysBound: Boolean(merchantId && privateKeyPem) };
}

// One signed POST with an explicit key pair — the payment client's exact
// signing scheme ("POST\n<path>\n<timestamp>\n<digest>"), independent of the
// environment this Worker runs in so one Worker can audit both.
async function signedPost(creds, path, payload) {
  if (!creds.keysBound) return { status: 0, data: null, unbound: true };
  const body = JSON.stringify(payload);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const digest = await sha256Base64(body);
  const signature = await rsaSign(`POST\n${path}\n${timestamp}\n${digest}`, creds.privateKeyPem);
  const response = await fetch(`${WAFFO_API}${path}`, {
    method: "POST",
    headers: {
      "x-merchant-id": creds.merchantId,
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

function gql(creds, query, variables) {
  return signedPost(creds, "/v1/graphql", { query, ...(variables ? { variables } : {}) });
}

// Waffo stores metadata as a JSON string — parse before matching.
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

function usdPriceOf(p) {
  const usd = Array.isArray(p?.prices) ? p.prices.find((x) => x?.currency === "USD") : null;
  return usd?.priceInfo?.amount ?? null;
}

// Verbatim error text — recorded, never summarised away.
function verbatim(res) {
  if (res.unbound) return "keys unbound";
  if (res.data?.errors?.length) return JSON.stringify(res.data.errors);
  if (res.data && Object.keys(res.data).length) return JSON.stringify(res.data).slice(0, 400);
  return `http ${res.status}`;
}

const isNotFound = (res) => res.status === 404 || res.status === 405 || JSON.stringify(res.data ?? {}).includes("not found");

async function listOnetime(creds, storeId) {
  const res = await gql(creds, STORE_QUERY_AUDIT.query, { storeId });
  const rows = Array.isArray(res.data?.data?.onetimeProducts) ? res.data.data.onetimeProducts : null;
  return { res, rows, subs: Array.isArray(res.data?.data?.subscriptionProducts) ? res.data.data.subscriptionProducts : [] };
}

// Which products have real orders? Waffo orders may not carry a product link
// field on every schema — introspect once and use the first link field that
// exists. When no link field exists at all, orders are "unknown" and the
// caller archives instead of hard-deleting.
async function orderedProductIds(creds, storeId) {
  const intro = await gql(creds, 'query { __type(name: "OnetimeOrder") { fields { name } } }');
  const fields = (intro.data?.data?.__type?.fields ?? []).map((f) => f.name);
  const link = ["productId", "onetimeProductId", "product", "onetimeProduct"].find((n) => fields.includes(n));
  if (!link) return { known: false, ids: new Set(), field: null, error: null };
  const object = link === "product" || link === "onetimeProduct";
  const q = `query($storeId: String!) { onetimeOrders(storeId: $storeId, limit: 100) { id ${link}${object ? " { id }" : ""} } }`;
  const res = await gql(creds, q, { storeId });
  if (res.data?.errors) return { known: false, ids: new Set(), field: link, error: JSON.stringify(res.data.errors).slice(0, 400) };
  const rows = Array.isArray(res.data?.data?.onetimeOrders) ? res.data.data.onetimeOrders : [];
  const ids = new Set(
    rows
      .map((r) => (object ? r?.[link]?.id : typeof r?.[link] === "string" ? r[link] : null))
      .filter(Boolean)
  );
  return { known: true, ids, field: link, error: null };
}

async function webhooksOf(creds, storeId) {
  const q = "query($storeId: String!) { store(id: $storeId) { storeWebhooks { id channel url events testMode createdAt } } }";
  const res = await gql(creds, q, { storeId });
  if (res.data?.errors) return { ok: false, hooks: [], error: JSON.stringify(res.data.errors).slice(0, 400) };
  const hooks = res.data?.data?.store?.storeWebhooks;
  return Array.isArray(hooks) ? { ok: true, hooks, error: null } : { ok: false, hooks: [], error: `http ${res.status}` };
}

// Classify one environment's onetime products against the baseline.
// kept: this project + baseline tier + exact USD price (duplicates beyond the
// first become stale). stale: this project but not a baseline tier, a wrong
// price, or a same-tier duplicate. foreign: another shipsite_project_id —
// reported, never touched.
function classify(rows, projectId) {
  const tiers = new Map(BASELINE_TIERS.filter((b) => b.kind !== "subscription").map((b) => [b.tier, b]));
  const byTier = new Map();
  const stale = [];
  const foreign = [];
  for (const p of rows) {
    const meta = metaOf(p);
    if (meta.shipsite_project_id !== projectId) {
      foreign.push(p);
      continue;
    }
    const tier = meta.shipsite_tier_id;
    const b = tiers.get(tier);
    const price = usdPriceOf(p);
    if (!b || price === null || Number(price) !== Number(b.amount)) {
      stale.push({ p, reason: !b ? "stale_tier" : "wrong_price" });
      continue;
    }
    const arr = byTier.get(tier) ?? [];
    arr.push(p);
    byTier.set(tier, arr);
  }
  const kept = new Map();
  for (const [tier, arr] of byTier) {
    arr.sort((a, b) => {
      const active = (String(b.status).toLowerCase() === "active") - (String(a.status).toLowerCase() === "active");
      return active !== 0 ? active : String(a.id).localeCompare(String(b.id));
    });
    kept.set(tier, arr[0]);
    for (const dup of arr.slice(1)) stale.push({ p: dup, reason: "duplicate" });
  }
  return { kept, stale, foreign };
}

async function createBaselineProduct(creds, storeId, projectId, b) {
  const payload = {
    storeId,
    name: b.name,
    prices: { USD: { amount: b.amount, taxIncluded: false, taxCategory: "saas" } },
    metadata: { shipsite_project_id: projectId, shipsite_tier_id: b.tier },
  };
  let path = "/v1/actions/onetime-product/create-product";
  if (b.kind === "subscription") {
    path = "/v1/actions/subscription-product/create-product";
    payload.billingPeriod = b.billingPeriod === "yearly" ? "yearly" : "monthly";
  }
  const res = await signedPost(creds, path, payload);
  let product = null;
  const d = res.data?.data;
  if (d && typeof d === "object") {
    for (const v of Object.values(d)) {
      if (v && typeof v === "object" && v.id) {
        product = v;
        break;
      }
    }
  }
  return { res, product };
}

async function activateProduct(creds, id, kind = "onetime") {
  const path = kind === "subscription"
    ? "/v1/actions/subscription-product/update-status"
    : "/v1/actions/onetime-product/update-status";
  return signedPost(creds, path, { id, status: "active" });
}

// Buyer subscriptions of the store (id/status only, no personal data). Used
// to guard subscription-product archiving: a product with an active buyer
// subscription is never archived.
async function activeBuyerSubscriptions(creds, storeId) {
  const tries = [
    `query($storeId: String!) { subscriptionOrders(storeId: $storeId, limit: 100) { id status } }`,
    `query($storeId: String!) { subscriptionOrders(filter: { storeId: { eq: $storeId } }, limit: 100) { id status } }`,
  ];
  let lastErr = null;
  for (const query of tries) {
    const res = await gql(creds, query, { storeId });
    const rows = res.data?.data?.subscriptionOrders;
    if (Array.isArray(rows)) {
      return { known: true, active: rows.some((r) => String(r?.status).toLowerCase() === "active"), count: rows.length };
    }
    lastErr = verbatim(res);
  }
  return { known: false, active: false, error: lastErr };
}

// Subscription products: the baseline is entirely one-time, so every
// subscription product carrying this project's tag is a retired tier.
// Never hard-deleted: archived (update-status inactive) only when the store
// has no active buyer subscription; otherwise kept, with the reason recorded.
async function handleSubs(out, creds, storeId, subs, projectId, apply) {
  // The subscription baseline now exists (pro $4.99/monthly), so baseline
  // membership + price decide keep vs archive.
  const subBaseline = BASELINE_TIERS.filter((b) => b.kind === "subscription");
  const rows = [];
  const subKept = new Map();
  let buyers = null;
  for (const p of subs) {
    const meta = metaOf(p);
    const ours = meta.shipsite_project_id === projectId;
    const b = subBaseline.find((x) => x.tier === meta.shipsite_tier_id);
    const price = usdPriceOf(p);
    const wrongPrice = b !== undefined && (price === null || Number(price) !== Number(b.amount));
    const stale = ours && (b === undefined || wrongPrice);
    const row = {
      id: p?.id ?? null,
      tier: meta.shipsite_tier_id ?? null,
      status: p?.status ?? null,
      price,
      disposition: !ours ? "untouched_foreign_project" : b === undefined ? "stale_tier" : wrongPrice ? "wrong_price" : "kept",
    };
    if (row.disposition === "kept") subKept.set(row.tier, p);
    if (apply && stale) {
      if (!buyers) buyers = await activeBuyerSubscriptions(creds, storeId);
      if (!buyers.known) {
        row.disposition = "kept_unverified";
        row.detail = `subscription list unavailable (${buyers.error ?? "unknown"}) — not archived`;
        out.errors.push(`subscription ${p.id}: ${row.detail}`);
      } else if (buyers.active) {
        row.disposition = "kept_active_subscribers";
        row.detail = `active buyer subscription(s) present (${buyers.count}) — not archived`;
      } else {
        const r = await signedPost(creds, "/v1/actions/subscription-product/update-status", { id: p.id, status: "inactive" });
        const ok = !r.unbound && r.status >= 200 && r.status < 300 && !r.data?.errors;
        row.disposition = ok ? "archived" : "archive_failed";
        row.detail = ok ? "update-status inactive ok (no active buyer subscriptions)" : verbatim(r);
        if (!ok) out.errors.push(`archive subscription ${p.id}: ${verbatim(r)}`);
        else out.actions.push({ id: p.id, reason: "stale_tier_subscription", disposition: "archived", detail: "subscription-product update-status inactive ok" });
      }
    }
    rows.push(row);
  }
  out.subscriptionProducts = rows;
  return { kept: subKept };
}

// Delete (owner explicitly authorized the hard delete of this project's
// non-baseline products). The documented REST surface has no delete-product
// action, so it is probed once; a refusal falls back to the update-status
// archive, with the verbatim error recorded either way.
async function removeProduct(creds, id) {
  const del = await signedPost(creds, "/v1/actions/onetime-product/delete-product", { id });
  if (!del.unbound && del.status >= 200 && del.status < 300 && !del.data?.errors) {
    return { disposition: "deleted", detail: "delete-product ok", del };
  }
  const delErr = verbatim(del);
  const res = await signedPost(creds, "/v1/actions/onetime-product/update-status", { id, status: "inactive" });
  const ok = !res.unbound && res.status >= 200 && res.status < 300 && !res.data?.errors;
  return { disposition: ok ? "archived" : "remove_failed", detail: `delete refused (${delErr}) → update-status inactive ${ok ? "ok" : `failed (${verbatim(res)})`}`, del };
}

function publicProduct(p, disposition, detail) {
  const meta = metaOf(p);
  return {
    id: p?.id ?? null,
    name: p?.name ?? null,
    status: p?.status ?? null,
    price: usdPriceOf(p),
    currency: Array.isArray(p?.prices) ? p.prices.find((x) => x?.currency === "USD")?.currency ?? null : null,
    metadata: meta,
    disposition,
    ...(detail ? { detail } : {}),
  };
}

// Audit (and, when apply, sync) ONE environment. `apply` enables writes.
// `testKept` (live env only) is the test environment's kept map, so a live
// tier missing here can be published from its test twin before a fresh
// create is attempted.
async function auditEnv(env, mode, storeId, projectId, apply, testKept) {
  const creds = credsFor(env, mode);
  const out = { mode, keysBound: creds.keysBound, errors: [], actions: [] };
  if (!creds.keysBound) return out;
  const { res, rows, subs } = await listOnetime(creds, storeId);
  if (res.unbound || res.status !== 200 || !rows) {
    out.errors.push(`list failed: ${verbatim(res)}`);
    return out;
  }
  const subsKept = (await handleSubs(out, creds, storeId, subs, projectId, apply)).kept ?? new Map();
  const orders = await orderedProductIds(creds, storeId);
  out.orderLink = orders.known ? orders.field : `unknown${orders.error ? ` (${orders.error})` : ""}`;
  if (orders.error) out.errors.push(orders.error);
  const { kept, stale, foreign } = classify(rows, projectId);

  // 1. Stale products: hard delete (owner-authorized), archive when orders
  // exist or when the order link is unknown (live safety).
  for (const { p, reason } of stale) {
    if (!apply) {
      out.actions.push({ id: p?.id, reason, would: orders.ids.has(p.id) || !orders.known ? "archive" : "delete" });
      continue;
    }
    if (orders.ids.has(p.id)) {
      const r = await signedPost(creds, "/v1/actions/onetime-product/update-status", { id: p.id, status: "inactive" });
      const ok = !r.unbound && r.status >= 200 && r.status < 300 && !r.data?.errors;
      out.actions.push({ id: p.id, reason, disposition: ok ? "archived" : "archive_failed", detail: ok ? "has orders — archived" : verbatim(r) });
      if (!ok) out.errors.push(`archive ${p.id}: ${verbatim(r)}`);
    } else if (!orders.known && mode === "live") {
      const r = await signedPost(creds, "/v1/actions/onetime-product/update-status", { id: p.id, status: "inactive" });
      const ok = !r.unbound && r.status >= 200 && r.status < 300 && !r.data?.errors;
      out.actions.push({ id: p.id, reason, disposition: ok ? "archived" : "archive_failed", detail: ok ? "live order link unknown — archived" : verbatim(r) });
      if (!ok) out.errors.push(`archive ${p.id}: ${verbatim(r)}`);
    } else {
      const r = await removeProduct(creds, p.id);
      out.actions.push({ id: p.id, reason, disposition: r.disposition, detail: r.detail });
      if (r.disposition === "remove_failed") out.errors.push(`delete ${p.id}: ${r.detail}`);
    }
  }

  // 2. Kept products must be active for checkout to find them (both kinds).
  for (const b of BASELINE_TIERS) {
    const p = b.kind === "subscription" ? subsKept.get(b.tier) : kept.get(b.tier);
    if (p && String(p.status).toLowerCase() !== "active" && apply) {
      const r = await activateProduct(creds, p.id, b.kind);
      const ok = !r.unbound && r.status >= 200 && r.status < 300 && !r.data?.errors;
      out.actions.push({ id: p.id, reason: "kept_inactive", disposition: ok ? "activated" : "activate_failed", detail: ok ? "update-status active ok" : verbatim(r) });
      if (!ok) out.errors.push(`activate ${p.id}: ${verbatim(r)}`);
    }
  }

  // 3. Missing tiers: create + activate. In live, prefer publishing the test
  // environment's matching product (docs: publish-product is the one-way
  // test→prod promotion); record any refusal verbatim (e.g. KYB).
  for (const b of BASELINE_TIERS) {
    if (kept.has(b.tier)) continue;
    if (!apply) {
      out.actions.push({ tier: b.tier, would: mode === "live" ? "publish-or-create" : "create" });
      continue;
    }
    if (mode === "live") {
      const twin = testKept?.get?.(b.tier);
      let published = false;
      if (twin?.id) {
        const pubPath = b.kind === "subscription" ? "/v1/actions/subscription-product/publish-product" : "/v1/actions/onetime-product/publish-product";
        let r = await signedPost(creds, pubPath, { id: twin.id });
        if (r.unbound) r = await signedPost(credsFor(env, "test"), pubPath, { id: twin.id });
        if (!r.unbound && r.status >= 200 && r.status < 300 && !r.data?.errors) {
          published = true;
          out.actions.push({ tier: b.tier, disposition: "published_from_test", detail: `publish-product ${twin.id} ok` });
        } else {
          out.errors.push(`publish ${b.tier} from test ${twin.id}: ${verbatim(r)}`);
        }
      }
      if (published) continue;
    }
    {
      const c = await createBaselineProduct(creds, storeId, projectId, b);
      if (c.unbound || c.res.status < 200 || c.res.status >= 300 || c.res.data?.errors || !c.product?.id) {
        out.errors.push(`create ${b.tier}: ${verbatim(c.res)}`);
        out.actions.push({ tier: b.tier, disposition: "create_failed", detail: verbatim(c.res) });
        continue;
      }
      out.actions.push({ tier: b.tier, disposition: "created", id: c.product.id, detail: `create-product ok (${mode})` });
      const a = await activateProduct(creds, c.product.id, b.kind);
      const ok = !a.unbound && a.status >= 200 && a.status < 300 && !a.data?.errors;
      out.actions.push({ tier: b.tier, disposition: ok ? "activated" : "activate_failed", id: c.product.id, detail: ok ? "update-status active ok" : verbatim(a) });
      if (!ok) out.errors.push(`activate ${c.product.id}: ${verbatim(a)}`);
    }
  }

  // 4. Final state, straight from a fresh read (both product kinds).
  const final = await listOnetime(creds, storeId);
  const finalOnetime = Array.isArray(final.res?.data?.data?.onetimeProducts) ? final.res.data.data.onetimeProducts : null;
  const finalSubs = Array.isArray(final.res?.data?.data?.subscriptionProducts) ? final.res.data.data.subscriptionProducts : [];
  if (final.res.status === 200 && finalOnetime) {
    const keptFinal = classify(finalOnetime, projectId);
    const keptSubFinal = new Map();
    for (const p of finalSubs) {
      const meta = metaOf(p);
      if (meta.shipsite_project_id !== projectId) continue;
      const b = BASELINE_TIERS.find((x) => x.kind === "subscription" && x.tier === meta.shipsite_tier_id);
      if (b && Number(usdPriceOf(p)) === Number(b.amount)) keptSubFinal.set(b.tier, p);
    }
    out.finalProducts = [...finalOnetime, ...finalSubs].map((p) => {
      const meta = metaOf(p);
      if (meta.shipsite_project_id !== projectId) return publicProduct(p, "untouched_foreign_project");
      const b = BASELINE_TIERS.find((x) => x.tier === meta.shipsite_tier_id);
      const keptFirst = b ? (b.kind === "subscription" ? keptSubFinal.get(b.tier) : keptFinal.kept.get(b.tier)) : null;
      if (b && Number(usdPriceOf(p)) === Number(b.amount) && keptFirst?.id === p.id) return publicProduct(p, "kept");
      const acted = out.actions.find((x) => x.id === p.id);
      if (acted) return publicProduct(p, acted.disposition, acted.detail);
      if (out.actions.some((x) => x.id === p.id || (x.tier === meta.shipsite_tier_id && x.disposition === "created") )) return publicProduct(p, acted?.disposition ?? "created");
      return publicProduct(p, "stale");
    });
    out.tierResolution = Object.fromEntries(
      BASELINE_TIERS.map((b) => {
        const pool = b.kind === "subscription" ? finalSubs : finalOnetime;
        const match = pool.find(
          (p) => metaOf(p).shipsite_project_id === projectId && metaOf(p).shipsite_tier_id === b.tier && String(p.status).toLowerCase() === "active" && Number(usdPriceOf(p)) === Number(b.amount)
        );
        return [b.tier, match ? { id: match.id, price: usdPriceOf(match) } : null];
      })
    );
  } else {
    out.errors.push(`final list failed: ${verbatim(final.res)}`);
  }

  // 5. Webhook registration status (report only — registration happens at
  // go-live on the live origin, per the payment rules).
  const wh = await webhooksOf(creds, storeId);
  out.webhooks = { ok: wh.ok, error: wh.error, hooks: wh.hooks.map((h) => ({ id: h.id, channel: h.channel, url: h.url, events: h.events, testMode: h.testMode })) };

  return out;
}

// GET /api/waffo-sync — audit. POST /api/waffo-sync — apply.
export async function waffoSync(request, env) {
  if (request.method !== "GET" && request.method !== "POST") {
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }
  if (!adminTokenOk(request)) {
    return json({ ok: false, error: "admin_token_required" }, 403);
  }
  const storeId = env.WAFFO_STORE_ID;
  const projectId = env.ShipsSiteProjectId || env.SHIPSITE_PROJECT_ID || "";
  if (!storeId || !projectId) return json({ ok: false, error: "store_or_project_unbound", storeId: Boolean(storeId), project: Boolean(projectId) }, 500);
  const apply = request.method === "POST";

  const test = await auditEnv(env, "test", storeId, projectId, apply, null);
  const live = await auditEnv(env, "live", storeId, projectId, apply, test.tierResolution ? testKeptMapFromResolution(test) : null);

  return json({
    ok: test.errors.length === 0 && live.errors.length === 0,
    storeId,
    project: projectId,
    apply,
    baseline: BASELINE_TIERS,
    environments: { test, live },
    note: "owner diagnostics — Waffo store audit/sync; no key material, no buyer personal data",
  });
}

// The live pass needs the test environment's kept products (id per tier).
// Rebuild that map from the test pass's tier resolution (id + price + active
// were the criteria the resolution already checked).
function testKeptMapFromResolution(test) {
  const map = new Map();
  for (const [tier, v] of Object.entries(test.tierResolution ?? {})) {
    if (v?.id) map.set(tier, { id: v.id });
  }
  return map;
}
