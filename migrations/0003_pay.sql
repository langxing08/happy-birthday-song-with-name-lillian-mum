-- One order per provider purchase, one entitlement row per buyer + tier.
-- Preview and production each have their own D1, so test money never mixes
-- with real money.
CREATE TABLE IF NOT EXISTS shipsite_orders (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_order_id TEXT,
  provider_customer_id TEXT,
  provider_payment_id TEXT,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL,
  amount_usd REAL,
  email TEXT,
  payload TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipsite_orders_provider ON shipsite_orders (provider, provider_order_id);
CREATE INDEX IF NOT EXISTS idx_shipsite_orders_email ON shipsite_orders (email);

CREATE TABLE IF NOT EXISTS shipsite_entitlements (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  order_id TEXT,
  granted_at TEXT NOT NULL,
  revoked_at TEXT,
  UNIQUE (email, tier_id, project_id)
);
CREATE INDEX IF NOT EXISTS idx_shipsite_entitlements_email ON shipsite_entitlements (email);
