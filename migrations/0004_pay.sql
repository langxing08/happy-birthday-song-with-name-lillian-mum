-- 0004_pay: creates the tables 0003_pay declares but could not create on the
-- remote databases: 0003 was recorded as applied there under an older schema
-- (shipsite_pay_orders / shipsite_pay_events), so its current content — the
-- schema backend/pay.mjs actually queries — never ran. This migration makes
-- the remote databases match the code. The leftover shipsite_pay_* tables are
-- kept untouched.
CREATE TABLE IF NOT EXISTS shipsite_orders (
  id TEXT PRIMARY KEY,
  tier_id TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'waffo',
  status TEXT NOT NULL DEFAULT 'pending',
  provider_order_id TEXT,
  provider_session_id TEXT,
  provider_customer_id TEXT,
  provider_payment_id TEXT,
  provider_invoice_id TEXT,
  email TEXT,
  amount_usd REAL,
  currency TEXT NOT NULL DEFAULT 'USD',
  buyer_token_hash TEXT,
  metadata TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_session ON shipsite_orders (provider_session_id);
CREATE INDEX IF NOT EXISTS idx_orders_buyer ON shipsite_orders (buyer_token_hash);
CREATE INDEX IF NOT EXISTS idx_orders_tier ON shipsite_orders (tier_id, status);
CREATE TABLE IF NOT EXISTS shipsite_applied_events (
  event_id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);
