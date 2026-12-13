-- 0003_pay: the $3.99 full-MP3 unlock (offer B: free preview, paid download).
-- shipsite_orders holds one row per purchase; the buyer cookie names the
-- order by its hashed token, so a guest buyer keeps their unlock on any
-- device that carries the cookie. shipsite_applied_events keeps webhook ids
-- so every provider event is applied once.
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
