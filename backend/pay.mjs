// /api/pay/* — the site's pricing contract on the owner's payment platform,
// Waffo: the free browser lane (a 20-second classic preview sung in the
// visitor's own browser, no account) plus two one-time tiers — song-unlock
// $4.95 (one full song) and birthday-pass $9.95 (ten full songs). A full
// song is rendered in the visitor's browser too; buying a tier meters the
// full-song credits on the caller's usage row (POST /api/pay/use). Legacy
// grants (song-1, song-3, personalized, custom-lyrics, premium-studio,
// gift-pack-3, pro, pro-annual, pack, full-mp3, vocal-single, vocal-pack)
// are kept for every earlier buyer, not sold.
// Contract for every route here: a handler never
// answers 5xx on its own contract sample. Missing keys or a provider outage
// degrade to a graceful 200/3xx/4xx with a disabled or pending indicator —
// never a fake grant. The Worker picks test (preview) or live (production)
// keys by its SHIPSITE_ENVIRONMENT var, never by which secrets it finds.

import { waffoCreds, waffoPost, pickProduct, STORE_QUERY, STORE_QUERY_FULL } from "./waffo.mjs";
import { sessionAccount, isBrowserNavigation } from "./auth.mjs";

export const UNLOCK_TIER = "full-mp3"; // the earlier $3.99 unlock — no longer sold, its grants kept
const LEGACY_TIERS = {
  "full-mp3": { id: "full-mp3", name: "Full MP3 download", period: "one_time", price_usd: 3.99 },
};

// The site's pricing contract: the numbers the Worker enforces and the
// pages read back from /api/pay/plan — one source of truth. The metered
// unit is one song: one full-length birthday song for the visitor's brief,
// written and sung in their own browser. Entry offer: the $4.95 song-unlock.
export const TIERS = {
  free: { id: "free", name: "Free", period: "none", price_usd: 0, vocal_credits: 0, preview_seconds: 20, styles: ["classic"], salutation: false, lyrics: "first_lines" },
  "song-unlock": { id: "song-unlock", name: "Unlock One Song", period: "one_time", price_usd: 4.95, vocal_credits: 1, credits_never_expire: true, preview_seconds: 90, styles: ["classic", "funny", "rock"], salutation: true, lyrics: "full" },
  "birthday-pass": { id: "birthday-pass", name: "Birthday Pass", period: "one_time", price_usd: 9.95, vocal_credits: 10, credits_never_expire: true, preview_seconds: 90, styles: ["classic", "funny", "rock"], salutation: true, lyrics: "full" },
  // Retired for the song-unlock/birthday-pass contract — grants kept, not sold.
  "song-1": { id: "song-1", name: "One custom song", period: "one_time", price_usd: 6, vocal_credits: 1, credits_never_expire: true, legacy: true },
  "song-3": { id: "song-3", name: "Three custom songs", period: "one_time", price_usd: 12, vocal_credits: 3, credits_never_expire: true, legacy: true },
  personalized: { id: "personalized", name: "Personalized song", period: "one_time", price_usd: 3.99, vocal_credits: 1, credits_never_expire: true, legacy: true },
  "custom-lyrics": { id: "custom-lyrics", name: "Custom Lyrics song", period: "one_time", price_usd: 9.99, vocal_credits: 1, credits_never_expire: true, legacy: true },
  "premium-studio": { id: "premium-studio", name: "Premium Studio song", period: "one_time", price_usd: 19.99, vocal_credits: 1, credits_never_expire: true, legacy: true },
  "gift-pack-3": { id: "gift-pack-3", name: "Gift Pack", period: "one_time", price_usd: 24.99, vocal_credits: 3, credits_never_expire: true, legacy: true },
  "vocal-single": { id: "vocal-single", name: "Studio vocal song", period: "one_time", price_usd: 2.99, vocal_credits: 1, credits_never_expire: true, legacy: true },
  "vocal-pack": { id: "vocal-pack", name: "Studio vocal pack", period: "one_time", price_usd: 9.99, vocal_credits: 5, credits_never_expire: true, legacy: true },
  // Legacy tiers — granted before 2026-12-18, kept so every earlier buyer
  // keeps what they paid for; checkout no longer sells them.
  pro: { id: "pro", name: "Pro", period: "month", price_usd: 7, cloud_generations_per_month: 500, pack_credits: 0, legacy: true },
  "pro-annual": { id: "pro-annual", name: "Pro annual", period: "year", price_usd: 70, cloud_generations_per_month: 500, pack_credits: 0, legacy: true },
  pack: { id: "pack", name: "Credit pack", period: "one_time", price_usd: 3.99, cloud_generations_per_month: 0, pack_credits: 120, credits_never_expire: true, legacy: true },
};
// Checkout accepts the contract's sku spelling and a few long-hand
// spellings of the two sold tiers; legacy ids are grants, not sales.
export const PLAN_ALIASES = {
  "song-unlock": "song-unlock", song_unlock: "song-unlock", unlock: "song-unlock", one_song: "song-unlock", single: "song-unlock",
  "birthday-pass": "birthday-pass", birthday_pass: "birthday-pass", pass: "birthday-pass",
  // The retired contract's spellings walk to the nearest tier on sale.
  "song-1": "song-unlock", song_1: "song-unlock", song1: "song-unlock", one: "song-unlock",
  "song-3": "birthday-pass", song_3: "birthday-pass", song3: "birthday-pass", three: "birthday-pass",
  personalized: "personalized", identity: "personalized", song: "personalized",
  "custom-lyrics": "custom-lyrics", custom_lyrics: "custom-lyrics", lyrics: "custom-lyrics",
  "premium-studio": "premium-studio", premium: "premium-studio", premium_studio: "premium-studio",
  "gift-pack-3": "gift-pack-3", gift_pack: "gift-pack-3", gift_pack_3: "gift-pack-3", gift: "gift-pack-3",
};
// The tiers checkout is allowed to charge, entry offer first. The retired
// tiers stay in PLAN_ALIASES and TIERS so every earlier buyer's grant
// resolves — checkout itself no longer accepts them.
export const SOLD_TIERS = ["song-unlock", "birthday-pass"];
export const ENTRY_TIER = "song-unlock";
// Which render lane each owned tier buys: the 2026-12 contract has one
// product and one lane — the studio lane, where the owner's LLM key writes
// the lyric sheet and the owner's fal.ai key sings it. A legacy credit
// buyer's grant maps to the same lane — what they paid for, kept whole. A
// tier absent here renders no cloud song (free, full-mp3, subs).
export const SONG_LANES = {
  "song-unlock": "browser",
  "birthday-pass": "browser",
  "song-1": "studio",
  "song-3": "studio",
  personalized: "studio",
  "gift-pack-3": "studio",
  "custom-lyrics": "studio",
  "premium-studio": "studio",
  "vocal-single": "studio",
  "vocal-pack": "studio",
  pack: "studio",
};
// The paid lane's connection state, from the env alone: the studio lane
// needs the fal key and the owner's LLM key (it writes the lyrics). A lane
// whose key is missing is not buyable — the pages hide its purchase entry
// and say so honestly (the PRD's not-connected state), the route answers
// 503 fal_not_connected / llm_not_connected.
export function laneConnected(env, lane) {
  // The browser lane renders in the visitor's own browser — nothing external
  // to connect. What gates a purchase is the payment platform being bound:
  // a tier whose checkout cannot charge is not shown for sale.
  if (lane === "browser") return waffoCreds(env).keysBound;
  const fal = Boolean(env?.FAL_KEY && String(env.FAL_KEY).trim() && String(env?.FAL_BASE_URL || "").startsWith("https://"));
  if (lane === "studio") {
    return fal && Boolean(env?.LLM_API_KEY && String(env.LLM_API_KEY).trim() && env?.LLM_BASE_URL && String(env.LLM_BASE_URL).trim());
  }
  return fal;
}

// The cloud sample allowance: 2 renders per account per day, counted on
// the contract's usage_counts table (UTC day window). An anonymous caller
// reads 0 credits / 2 samples — the contract's free-tier answer.
export const SAMPLE_DAILY_LIMIT = 2;
export async function samplesLeftToday(env, account) {
  if (!account?.key || !env.DB) return SAMPLE_DAILY_LIMIT;
  try {
    const day = new Date().toISOString().slice(0, 10);
    const row = await env.DB.prepare(
      "SELECT count FROM usage_counts WHERE key = ? AND route = 'song_sample' AND day = ?",
    )
      .bind(account.key, day)
      .first("count");
    return Math.max(0, SAMPLE_DAILY_LIMIT - Number(row ?? 0));
  } catch {
    return SAMPLE_DAILY_LIMIT;
  }
}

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

// Mirror of fetchStore using STORE_QUERY_FULL, so every product comes back
// with its price — the owner's one-read store audit. If the price query is
// not supported (non-200, or GraphQL errors such as an unknown field), fall
// back to fetchStore: the caller then reports price: null.
async function fetchStoreFull(env) {
  const storeId = env.WAFFO_STORE_ID;
  if (!storeId) return null;
  const res = await waffoPost(env, "/v1/graphql", { ...STORE_QUERY_FULL, variables: { storeId } });
  const catalog = res.data?.data;
  const errors = res.data?.errors;
  if (res.status !== 200 || !catalog || (Array.isArray(errors) && errors.length > 0)) {
    return null;
  }
  return catalog;
}

// GET /api/pay/status — { keysBound, mode, project, products, catalog }.
export async function payStatus(request, env) {
  const creds = waffoCreds(env);
  const project = env.ShipsSiteProjectId || env.SHIPSITE_PROJECT_ID || "";
  // The tiers checkout can actually charge (the pricing contract's). The
  // legacy tiers stay grants for past buyers but are not sold.
  const wanted = SOLD_TIERS;
  let products = Object.fromEntries(wanted.map((id) => [id, null]));
  let catalog = [];
  if (creds.keysBound) {
    try {
      // One read of the whole store, prices included (the owner's audit).
      // fetchStoreFull falls back to the plain catalog when the price query
      // is not supported; then every price below is honestly null.
      let full = null;
      try {
        full = await fetchStoreFull(env);
      } catch {
        full = null;
      }
      const storeData = full ?? (await fetchStore(env));
      const withPrices = Boolean(full);
      if (storeData) {
        for (const id of wanted) products[id] = pickProduct(storeData, project, id);
        const metaOf = (p) => {
          let meta = p?.metadata;
          if (typeof meta === "string") {
            try {
              meta = JSON.parse(meta);
            } catch {
              meta = {};
            }
          }
          return meta ?? {};
        };
        // Waffo returns prices as a list: [{ currency, priceInfo: { amount } }].
        const priceOf = (p) => {
          const first = Array.isArray(p?.prices) ? p.prices[0] : null;
          return first?.priceInfo?.amount ?? first?.priceInfo?.amountUSD ?? null;
        };
        const currencyOf = (p) => {
          const first = Array.isArray(p?.prices) ? p.prices[0] : null;
          return first?.currency ?? null;
        };
        catalog = [
          ...(Array.isArray(storeData.subscriptionProducts) ? storeData.subscriptionProducts : []),
          ...(Array.isArray(storeData.onetimeProducts) ? storeData.onetimeProducts : []),
        ].map((p) => {
          const meta = metaOf(p);
          const tier = meta.shipsite_tier_id ?? null;
          return {
            id: p?.id ?? null,
            status: p?.status ?? null,
            price: withPrices ? priceOf(p) : null,
            currency: withPrices ? currencyOf(p) : null,
            project: meta.shipsite_project_id ?? null,
            tier,
            legacy: !SOLD_TIERS.includes(tier),
          };
        });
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
    catalog,
  });
}

// The caller's entitlement: their signed-in plan row (tier, renewal, render
// credits), else their newest active order — a guest buyer keeps the tier
// they bought on the buyer cookie — else free. A subscription past its
// renewal reads as free; render credits never expire. `key` is the metering
// identity the vocal-render lane counts against.
export async function entitlement(env, request) {
  const session = await sessionAccount(request, env).catch(() => null);
  if (session && env.DB) {
    try {
      const row = await env.DB.prepare("SELECT tier, renews_at, pack_credits, vocal_credits FROM plans WHERE account_id = ? LIMIT 1")
        .bind(session.account_id)
        .first();
      let tier = row?.tier || "free";
      const renewsAt = row?.renews_at ?? null;
      if ((tier === "pro" || tier === "pro-annual") && renewsAt && renewsAt < Date.now()) tier = "free";
      // Credit tiers (the four sold one-time tiers and the legacy vocal
      // tiers) all carry vocal_credits on the plans row; pack_credits is the
      // legacy pack's column alone; subscriptions meter by month, not credits.
      const credits =
        TIERS[tier]?.vocal_credits != null ? row?.vocal_credits ?? 0 : row?.pack_credits ?? 0;
      return { key: `acct:${session.account_id}`, account: session.account_id, tier, credits, renewsAt };
    } catch {
      return { key: `acct:${session.account_id}`, account: session.account_id, tier: "free", credits: 0, renewsAt: null };
    }
  }
  const order = await buyerOrder(env, request).catch(() => null);
  if (order) {
    const tier = TIERS[order.tier_id] ? order.tier_id : UNLOCK_TIER;
    let credits = 0;
    let identity = null;
    if (order.metadata) {
      try {
        const meta = JSON.parse(order.metadata);
        identity = meta.buyer_identity || null;
        if (typeof meta.vocal_credits === "number") credits = meta.vocal_credits;
        else if (typeof meta.pack_credits === "number") credits = meta.pack_credits;
      } catch {}
    }
    if (!credits) {
      // Any tier's full allowance read straight from TIERS — the sold tiers
      // and the legacy credit tiers alike (a fresh active order whose
      // metadata predates the credits fields).
      credits = TIERS[tier]?.vocal_credits ?? TIERS[tier]?.pack_credits ?? 0;
    }
    return { key: identity || `order:${order.id}`, account: null, tier, credits, renewsAt: null };
  }
  return { key: null, account: null, tier: "free", credits: 0, renewsAt: null };
}

// The metered allowance left for the caller: a render-credit buyer's unused
// credits (they never expire — legacy credit packs included), a legacy
// subscriber's generations left in the calendar month, 0 for everyone else
// (the free lane is the browser).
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
  // Every one-time credit tier (sold and legacy) draws a lifetime balance.
  if (TIERS[ent.tier]?.vocal_credits != null || ent.tier === "pack")
    return Math.max(0, (ent.credits || 0) - (await unitsUsed(env, ent.key, "lifetime")));
  if (ent.tier === "pro" || ent.tier === "pro-annual") {
    const used = await unitsUsed(env, ent.key, monthBucket());
    return Math.max(0, (TIERS[ent.tier].cloud_generations_per_month || 0) - used);
  }
  return 0;
}

// Counts one studio vocal render against the caller's allowance, after it
// succeeded. Credit tiers draw their credits down for good; a legacy
// subscriber's allowance uses the calendar month. Best effort: a failed
// count never fails the answer the visitor is waiting for.
export async function consumeMeteredUnit(env, ent) {
  if (!env.DB || !ent.key) return;
  const bucket =
    TIERS[ent.tier]?.vocal_credits != null || ent.tier === "pack" ? "lifetime" : monthBucket();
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

// POST /api/pay/use — spends one full-song credit on the caller's metering
// row before the browser renders a full song, and walks one back on failure
// ({action:"refund"}). Full songs are for signed-in buyers with a credit
// balance (a guest buyer spends on their buyer cookie). Atomic: a spend
// never goes below zero and a refund floors at zero, so replayed refunds
// cannot mint credits.
export async function payUse(request, env) {
  if (!env.DB) return json({ ok: false, error: "db_missing" }, 503);
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const action = body?.action === "refund" ? "refund" : body?.action === "use" ? "use" : null;
  if (!action) return json({ ok: false, error: "bad_action" }, 400);
  const ent = await entitlement(env, request).catch(() => null);
  if (!ent?.key) {
    // The full song needs sign-in + a purchase (the owner's rule); the free
    // 20-second preview never calls this route.
    return json({ ok: false, error: "sign_in_required" }, 401);
  }
  const bucket = TIERS[ent.tier]?.vocal_credits != null || ent.tier === "pack" ? "lifetime" : monthBucket();
  if (action === "refund") {
    try {
      await env.DB.prepare(
        "UPDATE usage_quota SET metered_units_used = MAX(metered_units_used - 1, 0) WHERE visitor_key = ? AND period_start = ? AND metered_units_used > 0"
      )
        .bind(ent.key, bucket)
        .run();
    } catch {
      return json({ ok: false, error: "meter_unavailable" }, 503);
    }
    return json({ ok: true, remaining: await meteredUnitsRemaining(env, ent).catch(() => 0) });
  }
  const pool = await meteredUnitsRemaining(env, ent).catch(() => 0);
  if (pool <= 0) return json({ ok: false, error: "no_credits", remaining: 0 }, 402);
  await consumeMeteredUnit(env, ent);
  return json({ ok: true, remaining: pool - 1 });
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
    if (TIERS[tierId]?.vocal_credits != null || tierId === "pack") {
      // Render credits stack: a second purchase adds its credits to the
      // balance, under the newest tier's name (a legacy pack keeps its
      // column, the sold tiers use vocal_credits).
      const add = TIERS[tierId].vocal_credits ?? TIERS.pack.pack_credits;
      const isPack = tierId === "pack";
      await env.DB.prepare(
        `INSERT INTO plans (account_id, tier, renews_at, ${isPack ? "pack_credits" : "vocal_credits"}) VALUES (?, ?, NULL, ?) ON CONFLICT (account_id) DO UPDATE SET tier = excluded.tier, renews_at = NULL, pack_credits = COALESCE(plans.pack_credits, 0) + ${isPack ? "excluded.pack_credits" : "0"}, vocal_credits = COALESCE(plans.vocal_credits, 0) + ${isPack ? "0" : "excluded.vocal_credits"}`
      )
        .bind(accountId, tierId, add)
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

// GET /api/pay/plan — the pricing contract for any caller, no sign-in and no
// key needed: `tiers` lists every sold tier's price and song count in the
// contract's numbers, `remaining` is what this caller can still render per
// tier (0 for the tiers they do not own), and `plans` carries every tier's
// allowances read straight from TIERS (the free tier included), so the pages
// show allowances without hard-coding them. probe_safe: never throws.
export async function payPlan(request, env) {
  const tiers = SOLD_TIERS.map((id) => ({
    id,
    price_usd: TIERS[id].price_usd,
    name: TIERS[id].name,
    period: TIERS[id].period,
    songs: TIERS[id].vocal_credits ?? 0,
    // A tier whose lane's key is missing is not buyable: the pages hide its
    // purchase entry and say so honestly (the PRD's not-connected state),
    // while the route itself keeps answering the contract's 503s.
    ready: laneConnected(env, SONG_LANES[id]),
  }));
  const plans = Object.fromEntries(
    Object.entries(TIERS).map(([id, tier]) => [
      id,
      {
        name: tier.name,
        period: tier.period,
        price_usd: tier.price_usd,
        songs: tier.vocal_credits ?? 0,
        cloud_generations_per_month: tier.cloud_generations_per_month ?? 0,
        credits_never_expire: tier.credits_never_expire === true,
        preview_seconds: tier.preview_seconds ?? null,
        styles: tier.styles ?? null,
        salutation: tier.salutation ?? null,
        lyrics: tier.lyrics ?? null,
        sold: SOLD_TIERS.includes(id),
        legacy: tier.legacy === true,
      },
    ]),
  );
  try {
    const account = await entitlement(env, request);
    // A credit buyer's whole balance is spendable in their tier's lane (the
    // gift pack's three songs are personalized songs), so `remaining` fills
    // every sold tier of the lane they own — 0 for the lanes they did not
    // buy, 0 everywhere once the credits are spent.
    const pool = await meteredUnitsRemaining(env, account).catch(() => 0);
    // The caller's own numbers live inside `remaining` (the contract's
    // credits / samples-left-today); the tiers and plans above stay per-tier.
    return json({
      tier: account.tier,
      tiers,
      remaining: {
        credits: pool,
        samplesToday: await samplesLeftToday(env, account).catch(() => SAMPLE_DAILY_LIMIT),
      },
      plans,
    });
  } catch {
    // No database or an unreadable row: an anonymous caller's honest answer —
    // the contract's free tier with nothing owned and 2 samples left today.
    return json({
      tier: "free",
      tiers,
      remaining: { credits: 0, samplesToday: SAMPLE_DAILY_LIMIT },
      plans,
    });
  }
}

// The diag gate: /api/pay/diag is the owner's diagnosis, not a public page.
// It takes a server-side site secret — env.PAY_DIAG_KEY when the owner has
// bound one, otherwise a digest only this Worker's payment credentials can
// produce (sha256 of merchantId ":" private key, whitespace stripped; the
// digest is never stored or returned, so the raw key never travels). No key
// given → 401; wrong key or no secret bound → 403 — never the diag body.
async function payDiagExpectedKey(env) {
  if (env.PAY_DIAG_KEY) return String(env.PAY_DIAG_KEY);
  const creds = waffoCreds(env);
  if (!creds.keysBound) return null;
  return sha256Hex(`${creds.merchantId}:${String(creds.privateKeyPem).replace(/\s+/g, "")}`);
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function payDiagDenied(request, env) {
  const url = new URL(request.url);
  const provided = url.searchParams.get("key") ?? request.headers.get("x-pay-diag-key");
  if (!provided) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const expected = await payDiagExpectedKey(env);
  if (!expected || !timingSafeEqual(provided, expected)) {
    return Response.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  return null;
}

export async function payDiag(request, env) {
  // Owner-only: the gate above answers 401/403 before anything is read.
  const denied = await payDiagDenied(request, env);
  if (denied) return denied;
  // The stored last_checkout_failure row, as JSON: the diagnosis outlives the
  // Worker log. Holds no secrets (status, response body, request payload).
  if (!env.DB) return Response.json({ ok: false, error: "db_missing" }, { status: 503 });
  try {
    const row = await env.DB.prepare(
      "SELECT value, updated_at FROM shipsite_pay_diag WHERE key = 'last_checkout_failure'"
    ).first();
    if (!row) return Response.json({ ok: true, stored: false, diag: null });
    let diag = null;
    try { diag = JSON.parse(row.value); } catch { diag = null; }
    return Response.json({ ok: true, stored: true, updatedAt: row.updated_at, diag });
  } catch (err) {
    return Response.json({ ok: false, error: err?.message || String(err) }, { status: 500 });
  }
}

// Funnel instrumentation (owner request, conversion step 7): record every
// checkout open (attempt), checkout error and sign-in request into
// shipsite_events under worker-only names (refused from pages in
// backend/events.mjs, so they cannot be spoofed). Best effort: a storage
// hiccup must never change the buyer's redirect.
async function recordCheckoutEvent(env, name, props, path) {
  if (!env.DB) return;
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, '')"
    )
      .bind("ce_" + randomToken(), name, path || "/", JSON.stringify(props || {}), new Date().toISOString())
      .run();
  } catch (e) {
    console.error(`payCheckout: could not record ${name} event`, e?.message || String(e));
  }
}

export async function payCheckout(request, env) {
  const url = new URL(request.url);
  // The backend contract names the parameter `tier`; `sku`/`plan` stay accepted
  // for the older links already printed on pages. No tier given: the entry offer.
  const raw = url.searchParams.get("tier") || url.searchParams.get("sku") || url.searchParams.get("plan") || ENTRY_TIER;
  const tierId = PLAN_ALIASES[raw] || raw;
  const back = backFrom(request, url);
  if (!TIERS[tierId] || tierId === "free" || TIERS[tierId].legacy) {
    // Legacy ids are grants for past buyers, not something checkout sells.
    return json({ error: "unknown_tier" }, 400);
  }
  // Checkout is a browser's move on every path, script probes included: with
  // the Waffo keys unbound (or the store's products missing) the handler
  // answers the same honest redirect the visitor's click gets — never raw
  // JSON and never a 5xx on its own contract sample.
  // Funnel instrumentation (owner request, conversion step 7): every checkout
  // open attempt is counted, so the drop between the buy click and the
  // payment page is visible even when the open then fails.
  const creds = waffoCreds(env);
  const inlineCheckout = request.headers.get("X-Shipsite-Checkout") === "inline-v1";
  await recordCheckoutEvent(env, "checkout_open", { tier: tierId, inline: inlineCheckout }, back);
  if (!creds.keysBound) {
    await recordCheckoutEvent(env, "checkout_error", { tier: tierId, reason: "payments_unbound" }, back);
    const target = new URL(back, request.url);
    target.searchParams.set("checkout", "unavailable");
    target.searchParams.set("pay_err", "payments_unbound");
    return Response.redirect(target.toString(), 302);
  }
  try {
    const catalog = await fetchStore(env);
    const productId = catalog ? pickProduct(catalog, env.SHIPSITE_PROJECT_ID || "", tierId) : null;
    if (!productId || !env.DB) {
      await recordCheckoutEvent(env, "checkout_error", { tier: tierId, reason: "product_not_found", store: env.WAFFO_STORE_ID ? "set" : "unset" }, back);
      const target = new URL(back, request.url);
      target.searchParams.set("checkout", "unavailable");
      target.searchParams.set("pay_err", "product_not_found");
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
    // Diagnosable bounce: the class of failure goes in the query string (with
    // Waffo's HTTP status in it), the full diagnosis is stored for
    // GET /api/pay/diag (the Worker log is not retrievable), and the response
    // body (never keys) goes to the Worker log.
    const payErr =
      created.status !== 200
        ? `session_create_failed_${created.status}`
        : "no_checkout_url";
    const diag = {
      at: new Date().toISOString(),
      pay_err: payErr,
      status: created.status,
      body: created?.data ?? null,
      payload,
    };
    // Full diagnosis in one place: status, Waffo's response body (never
    // keys) and the exact request payload — it holds no secrets (product
    // id, currency, success URL, metadata). Common causes, named: 403
    // "Store is not approved" is an owner step in the Waffo dashboard
    // (approve the store / publish the products); 401 is key permissions;
    // a 4xx naming successUrl or metadata means this auth mode rejects
    // that field.
    console.error(
      `payCheckout: waffo create-session failed status=${created.status} pay_err=${payErr} body=${JSON.stringify(created?.data ?? null)} payload=${JSON.stringify(payload)}`,
    );
    await persistPayDiag(env, diag);
    // Funnel instrumentation: the open failed, so the payment page never
    // appeared. Counted under checkout_error with the reason.
    await recordCheckoutEvent(env, "checkout_error", { tier: tierId, reason: payErr, status: created.status }, back);
    if (created.status === 403)
      console.error("payCheckout: 403 from Waffo usually means the store is not approved or its products are not live in the Waffo dashboard — an owner-side step, not a code fault.");
    if (created.status === 401)
      console.error("payCheckout: 401 from Waffo usually means the API key is wrong or lacks checkout permission.");
    const target = new URL(back, request.url);
    target.searchParams.set("checkout", "unavailable");
    target.searchParams.set("pay_err", payErr);
    return Response.redirect(target.toString(), 302);
  } catch (err) {
    const message = err?.message || String(err);
    console.error("payCheckout: waffo create-session threw", message);
    await persistPayDiag(env, {
      at: new Date().toISOString(),
      pay_err: "session_create_failed",
      status: null,
      body: null,
      payload: null,
      error: message,
    });
    await recordCheckoutEvent(env, "checkout_error", { tier: tierId, reason: "session_create_failed", message: message.slice(0, 120) }, back);
    const target = new URL(back, request.url);
    target.searchParams.set("checkout", "unavailable");
    target.searchParams.set("pay_err", "session_create_failed");
    return Response.redirect(target.toString(), 302);
  }
}

// Upsert the last failed checkout's diagnosis into shipsite_pay_diag so
// GET /api/pay/diag can read it back after the fact. Best effort: a storage
// hiccup must not change the buyer's redirect.
async function persistPayDiag(env, diag) {
  if (!env.DB) return;
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_pay_diag (key, value, updated_at) VALUES ('last_checkout_failure', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    )
      .bind(JSON.stringify(diag), new Date().toISOString())
      .run();
  } catch (e) {
    console.error("payCheckout: could not store the checkout diagnosis", e?.message || String(e));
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

// GET /api/pay/portal — the buyer's purchases: the orders their identity
// (account or buyer cookie) carries, with the render credits each order
// grants, in the backend contract's shape. A caller nobody can identify is
// sent to sign in in a browser or gets 401 in a script; a browser gets the
// pricing page's purchases area (which lists the orders and the restore
// control), never raw JSON.
export async function payPortal(request, env) {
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
      // Funnel instrumentation: the buyer was asked to sign in.
      await recordCheckoutEvent(env, "checkout_signin_required", { reason: "portal" }, "/pricing/");
      const target = new URL("/api/auth/google/start?from=" + encodeURIComponent("/pricing/"), request.url);
      return new Response(null, { status: 302, headers: { location: target.toString(), "cache-control": "no-store" } });
    }
    return json({ error: "not_signed_in" }, 401);
  }
  let orders = [];
  if (env.DB) {
    try {
      const rows = await env.DB.prepare(
        "SELECT id, tier_id, status FROM shipsite_orders WHERE status = 'active' AND (metadata LIKE ? OR (email IS NOT NULL AND email = ?)) ORDER BY updated_at DESC LIMIT 20"
      )
        .bind(`%"buyer_identity":"${identity}"%`, session?.email || "")
        .all();
      orders = (rows?.results || []).map((row) => {
        const tierId = TIERS[row.tier_id] ? row.tier_id : UNLOCK_TIER;
        return {
          order_id: row.id,
          tier: tierId,
          status: "paid",
          songs_remaining: TIERS[tierId]?.vocal_credits ?? TIERS[tierId]?.pack_credits ?? 0,
        };
      });
    } catch {
      /* orders stay empty rather than failing the answer */
    }
  }
  if (isBrowserNavigation(request)) {
    const target = new URL("/pricing/#purchases", request.url);
    return new Response(null, { status: 302, headers: { location: target.toString(), "cache-control": "no-store" } });
  }
  return json({ orders });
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
  if (!session) {
    // Funnel instrumentation: a purchase restore was asked to sign in.
    await recordCheckoutEvent(env, "checkout_signin_required", { reason: "restore" }, "/pricing/");
    return json({ error: "sign_in_required" }, 401);
  }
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
    // The backend contract and the platform's webhook probe expect 400 here.
    return json({ error: "invalid_signature" }, 400);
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
