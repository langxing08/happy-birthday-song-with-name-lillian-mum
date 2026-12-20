// Waffo signed client — the site's one payment provider (owner decision, 2026-12).
// Every call is a POST to the Waffo API signed with the merchant's RSA key,
// per owner-accounts.md (Waffo request signing):
//   timestamp:      Unix seconds
//   digest:         base64(SHA-256(body))
//   string to sign: "POST\n<path>\n<timestamp>\n<digest>"
//   x-signature:    base64 RSA-SHA256 over the string to sign
//   headers:        x-merchant-id, x-timestamp, x-signature
// The preview Worker holds the PAYMENT_TEST_* pair and charges test mode;
// the production Worker holds the live PAYMENT_* pair. The Worker picks the
// pair from its environment var (SHIPSITE_ENVIRONMENT), never from which
// keys it happens to find. mode is always "test" or "live" — the environment
// the Worker runs in decides it, even before the keys are bound; keysBound
// says whether this Worker can actually charge.

const WAFFO_API = "https://api.waffo.ai";
// Exported for the temporary diagnostic endpoint (backend/waffo-debug.mjs),
// which reuses this exact signing with the TEST key pair.
export { WAFFO_API };

// "test" | "live" — decided by the environment the Worker runs in, never by
// which keys it happens to find.
export function waffoCreds(env) {
  const mode = env.ShipsSiteEnvironment === "production" || env.SHIPSITE_ENVIRONMENT === "production" ? "live" : "test";
  const merchantId = mode === "live" ? env.PAYMENT_MERCHANT_ID : env.PAYMENT_TEST_MERCHANT_ID;
  const privateKeyPem = mode === "live" ? env.PAYMENT_PRIVATE_KEY : env.PAYMENT_TEST_PRIVATE_KEY;
  const keysBound = Boolean(merchantId && privateKeyPem);
  return { mode, merchantId, privateKeyPem, keysBound };
}

// Exported for the temporary diagnostic endpoint (backend/waffo-debug.mjs),
// which signs with the TEST pair using this exact signing code.
export { pemToDer, rsaSign, sha256Base64 };

function pemToDer(pem) {
  const body = String(pem)
    .replace(/-----BEGIN [^-]+-----/, "")
    .replace(/-----END [^-]+-----/, "")
    .replace(/\s+/g, "");
  const bin = atob(body);
  const der = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) der[i] = bin.charCodeAt(i);
  return der;
}

async function rsaSign(text, pem) {
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(pem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

// The digest Waffo signs over is base64(SHA-256(body)), not hex.
async function sha256Base64(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

// One signed POST to the Waffo API. Throws on transport failure; callers
// turn that into a graceful answer, never a 5xx on a contract sample.
export async function waffoPost(env, path, payload) {
  const creds = waffoCreds(env);
  if (!creds.keysBound) throw new Error("keys_unbound");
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
  return { status: response.status, data };
}

// This site's one store (its id is the WAFFO_STORE_ID var), never the first
// store the account lists.
export const STORE_QUERY = {
  // Waffo's GraphQL has no Store.products field (live probe 2026-12: "Cannot
  // query field \"products\" on type \"Store\"") — the catalog is the two
  // top-level listings, both filtered by this store's id.
  query:
    "query StoreCatalog($storeId: String!) { subscriptionProducts(storeId: $storeId) { id status metadata } onetimeProducts(storeId: $storeId) { id status metadata } }",
};

// The same signed catalog read with the price fields included, for the
// owner's store audit (GET /api/pay/status → "catalog"). Exported so
// backend/pay.mjs can request it; a Waffo schema without these fields is
// answered by the plain STORE_QUERY fallback in fetchStoreFull.
export const STORE_QUERY_FULL = {
  query:
    // Waffo's real schema (probe 2026-12: `price` is not a product field;
    // products carry a prices list): prices { currency priceInfo { amount } }.
    "query StoreCatalogFull($storeId: String!) { subscriptionProducts(storeId: $storeId) { id status prices { currency priceInfo { amount } } metadata } onetimeProducts(storeId: $storeId) { id status prices { currency priceInfo { amount } } metadata } }",
};

// Find this site's product for a tier: tagged shipsite_project_id (this
// project) and shipsite_tier_id (the tier), never another site's product.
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

export function pickProduct(catalog, projectId, tierId) {
  // Accepts either shape: the top-level listings ({ subscriptionProducts,
  // onetimeProducts }) or a legacy { data: { store: { products } } }.
  const products = [
    ...(Array.isArray(catalog?.subscriptionProducts) ? catalog.subscriptionProducts : []),
    ...(Array.isArray(catalog?.onetimeProducts) ? catalog.onetimeProducts : []),
    ...(Array.isArray(catalog?.data?.store?.products) ? catalog.data.store.products : []),
  ];
  const match = products
    .filter((p) => String(p?.status ?? "").toLowerCase() === "active")
    .concat(products.filter((p) => String(p?.status ?? "").toLowerCase() !== "active"))
    .find(
      (p) =>
        metaOf(p)?.shipsite_project_id === projectId && metaOf(p)?.shipsite_tier_id === tierId
    );
  return match ? match.id : null;
}
