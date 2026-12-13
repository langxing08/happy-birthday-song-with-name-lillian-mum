-- 0003_pay: the $3.99 full-MP3 unlock (Waffo checkout, backend /api/pay/*).
-- shipsite_pay_orders: one row per checkout attempt. ref is the buyer token
-- the /api/pay/return hop sets as a cookie and /api/pay/plan checks, so a
-- guest buyer's entitlement survives without an account. provider_order_id
-- is the Waffo order id the webhook carries.
CREATE TABLE IF NOT EXISTS shipsite_pay_orders (
  id TEXT PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  tier TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  amount_usd REAL,
  currency TEXT NOT NULL DEFAULT 'USD',
  email TEXT,
  provider TEXT NOT NULL DEFAULT 'waffo',
  provider_order_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pay_orders_email ON shipsite_pay_orders (email);
CREATE INDEX IF NOT EXISTS idx_pay_orders_provider_order ON shipsite_pay_orders (provider_order_id);
-- shipsite_pay_events: webhook event ids, so a replayed delivery is handled
-- once and an audited trail of purchase/refund events stays queryable.
-- shipsite_pay_products: the Waffo product id the site registered per tier
-- and mode (Waffo's API cannot list products, only fetch one by id, so the
-- id created here is the record /api/pay/status reports).
CREATE TABLE IF NOT EXISTS shipsite_pay_products (
  project TEXT NOT NULL,
  tier TEXT NOT NULL,
  mode TEXT NOT NULL,
  product_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (project, tier, mode)
);
CREATE TABLE IF NOT EXISTS shipsite_pay_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  order_id TEXT,
  payload TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL
);
