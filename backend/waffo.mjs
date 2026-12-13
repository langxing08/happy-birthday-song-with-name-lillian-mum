// The Waffo client (the owner's merchant of record): one place that knows
// the provider's API shapes, the key names and the webhook verification.
// Keys stay on the Worker; the page only ever sees this module's answers.
//
// Waffo is a merchant of record. Its SDK (@waffo/pancake-ts) signs every
// request with the merchant's RSA key, so there is no plain API key header:
//   new WaffoPancake({ merchantId, privateKey })
//     .onetimeProducts.create({ storeId, name, prices: { USD: { amount:
//       "3.99", taxCategory: "digital_goods" } }, metadata })
//     .onetimeProducts.publish({ id })           // test version → production
//     .checkout.createSession({ productId, currency, successUrl, metadata })
//       → { sessionId, checkoutUrl, expiresAt }
//   verifyWebhook(rawBody, signature, { environment: "test" | "prod" })
//     → WebhookEvent { eventId, eventType, data: { orderId, buyerEmail,
//       amount, chargedAmount, orderMetadata, … } }   (X-Waffo-Signature)
// The REST fallback (api.waffo.ai) signs POSTs with x-merchant-id,
// x-timestamp and x-signature = RSA-SHA256 over
// "POST\n<path>\n<timestamp>\n<sha256base64(body)>".
// Products cannot be listed through the SDK (only fetched by id), so the
// id this site registers is kept in D1 (shipsite_pay_products, 0003_pay.sql)
// and tagged with metadata for the platform's product search.
import { WaffoPancake, verifyWebhook as verifyWaffoWebhook } from "@waffo/pancake-ts";

/** Which key set this Worker charges with, from its environment — never
 * from which keys it happens to find: production always charges live. */
function credentials(env) {
  const production = env.SHIPSITE_ENVIRONMENT === "production";
  const merchant = production ? env.PAYMENT_MERCHANT_ID : (env.PAYMENT_TEST_MERCHANT_ID ?? env.PAYMENT_MERCHANT_ID);
  const pem = production ? env.PAYMENT_PRIVATE_KEY : (env.PAYMENT_TEST_PRIVATE_KEY ?? env.PAYMENT_PRIVATE_KEY);
  const privateKey = (pem ?? "").replace(/\\n/g, "\n").trim();
  return {
    merchant: merchant ?? "",
    privateKey,
    mode: production ? "live" : "test",
    keysBound: Boolean(merchant && privateKey),
  };
}

/** The product id registered for this tier+mode, from D1 (Waffo cannot
 * list products, so the id the site created is the record). */
async function storedProductId(env, tier, mode) {
  try {
    const row = await env.DB.prepare(
      `SELECT product_id FROM shipsite_pay_products WHERE project = ?1 AND tier = ?2 AND mode = ?3 LIMIT 1`
    )
      .bind(env.SHIPSITE_PROJECT_ID ?? "", tier.id, mode)
      .first();
    return row?.product_id ?? null;
  } catch {
    return null;
  }
}

async function storeProductId(env, tier, mode, productId) {
  await env.DB.prepare(
    `INSERT INTO shipsite_pay_products (project, tier, mode, product_id, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (project, tier, mode) DO UPDATE SET product_id = excluded.product_id`
  )
    .bind(env.SHIPSITE_PROJECT_ID ?? "", tier.id, mode, productId, new Date().toISOString())
    .run();
}

/** The site's one Waffo client: product lookup and creation, hosted
 * checkout creation and webhook verification for the pay routes. */
export function createWaffo(env) {
  const { merchant, privateKey, mode, keysBound } = credentials(env);
  let client = null;
  const getClient = () => {
    if (!client) client = new WaffoPancake({ merchantId: merchant, privateKey });
    return client;
  };

  const metadata = (tier, ref) => ({
    shipsite_project_id: env.SHIPSITE_PROJECT_ID ?? "",
    shipsite_tier_id: tier.id,
    ...(ref ? { shipsite_ref: ref } : {}),
  });

  return {
    keysBound,
    mode,

    /** The product id already registered for this tier (the pay contract:
     * look before you register — reuse what matches, tag for the search). */
    async findProductId(tier) {
      return storedProductId(env, tier, mode);
    },

    /** Register the tier once, tagged so QA and later runs find it. In the
     * live environment the test-created product is published to production;
     * with no test version, a live product is created and published. */
    async ensureProductId(tier) {
      const existing = await this.findProductId(tier);
      if (existing) return existing;
      const api = getClient();
      let productId = existing;
      if (mode === "live") {
        // Production charges the production version of the tier's product:
        // publish the test-created id, or create+publish when none exists.
        const testId = await storedProductId(env, tier, "test");
        if (testId) {
          await api.onetimeProducts.publish({ id: testId });
          productId = testId;
        } else {
          productId = await this.createProduct(api, tier, true);
        }
      } else {
        productId = await this.createProduct(api, tier, false);
      }
      if (!productId) throw new Error("waffo_no_product");
      await storeProductId(env, tier, mode, productId);
      return productId;
    },

    /** One create (+publish) round trip; returns the product id. */
    async createProduct(api, tier, publish) {
      const { product } = await api.onetimeProducts.create({
        storeId: env.WAFFO_STORE_ID,
        name: tier.name,
        prices: { USD: { amount: tier.amountUsd.toFixed(2), taxCategory: "digital_goods" } },
        metadata: metadata(tier),
      });
      const id = product?.id ?? null;
      if (id && publish) await api.onetimeProducts.publish({ id });
      return id;
    },

    /** A hosted checkout for the buyer's ref; Waffo collects payment and
     * returns them to the site's own /api/pay/return hop. */
    async createCheckout({ tier, ref, metadata: extra, returnUrl }) {
      const productId = await this.ensureProductId(tier);
      if (!productId) throw new Error("waffo_no_product");
      const session = await getClient().checkout.createSession({
        productId,
        currency: "USD",
        successUrl: returnUrl,
        metadata: { ...metadata(tier, ref), ...(extra ?? {}) },
      });
      return { id: session?.sessionId ?? null, url: session?.checkoutUrl ?? null };
    },

    /** Waffo's webhook: verified with the library's own check (Waffo's
     * platform public keys, picked by environment — no secret to paste). */
    async verifyWebhook(request) {
      const raw = await request.text();
      const signature = request.headers.get("X-Waffo-Signature") ?? "";
      const event = verifyWaffoWebhook(raw, signature, {
        environment: mode === "live" ? "prod" : "test",
      });
      // The plan's envelope, from the SDK's event: the amounts are display
      // strings (USD), metadata rides in data.orderMetadata.
      const data = event?.data ?? {};
      return {
        valid: true,
        event: {
          id: String(event?.eventId ?? event?.id ?? ""),
          type: String(event?.eventType ?? event?.type ?? ""),
          order: {
            id: String(data.orderId ?? ""),
            amount_usd: Number(data.chargedAmount ?? data.amount ?? NaN),
            metadata: data.orderMetadata ?? {},
            customer: { email: String(data.buyerEmail ?? "") },
          },
        },
      };
    },
  };
}
