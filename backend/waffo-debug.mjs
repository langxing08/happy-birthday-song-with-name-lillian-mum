// TEMPORARY DIAGNOSTIC (WaffoStoresDebug) — GET /api/waffo-stores only.
// A pure backend JSON endpoint the owner uses to diagnose the checkout
// 403/product_not_found failures: it lists every store on the merchant
// account in Waffo's test environment. No page links to it and it must be
// tightened or removed once the store diagnosis is closed.
// It reads the TEST key pair explicitly (the same PAYMENT_TEST_MERCHANT_ID /
// PAYMENT_TEST_PRIVATE_KEY names the payment code binds to the preview
// Worker) and never returns keys, the private key or signature material —
// store metadata only.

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
async function waffoTestGraphql(env, query) {
  const merchantId = env.PAYMENT_TEST_MERCHANT_ID;
  const privateKeyPem = env.PAYMENT_TEST_PRIVATE_KEY;
  if (!merchantId || !privateKeyPem) return { status: 0, data: null, unbound: true };
  const body = JSON.stringify({ query });
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const digest = await sha256Base64(body);
  const signature = await rsaSign(`POST\n/v1/graphql\n${timestamp}\n${digest}`, privateKeyPem);
  const response = await fetch(`${WAFFO_API}/v1/graphql`, {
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

// The spec's base body, exactly: {"query":"query { stores { id name status } }"}
const BASE_QUERY = "query { stores { id name status } }";
// Fields worth returning when the introspection says the type has them.
const WANTED_FIELDS = ["id", "name", "status", "createdAt", "slug", "environment"];

export async function waffoStoresDebug(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }
  const base = await waffoTestGraphql(env, BASE_QUERY);
  if (base.unbound) {
    // Test keys are bound to the preview Worker only — honest answer there
    // where they are missing, never a key hint or a partial listing.
    return json({ ok: false, error: "test_keys_unbound", note: "temporary diagnostic (WaffoStoresDebug)" }, 503);
  }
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
    const intro = await waffoTestGraphql(
      env,
      'query { __type(name: "Store") { fields { name } } }',
    );
    const introspected = (intro.data?.data?.__type?.fields ?? []).map((f) => f.name);
    out.storeFields = introspected.length ? introspected : null;
    const fields = WANTED_FIELDS.filter((f) => introspected.includes(f));
    if (fields.length > 3) {
      const extended = await waffoTestGraphql(
        env,
        `query { stores { ${fields.join(" ")} } }`,
      );
      if (extended.status === 200 && extended.data?.data?.stores && !extended.data?.errors) {
        out.stores = extended.data.data.stores;
      }
    }
  }
  return json(out);
}
