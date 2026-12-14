-- 0005_backend.sql — the 2026-12 pricing contract's tables (tiers pro,
-- pro-annual, pack-5; account entitlements + metered cloud renders). They sit
-- beside the older shipsite_* tables (contact, events, the earlier $3.99
-- unlock orders), whose rows stay untouched: a buyer of the old tier keeps
-- what they were granted. Never edit an applied migration; add the next one.

CREATE TABLE IF NOT EXISTS sessions (
  session_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  email TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions(account_id);

CREATE TABLE IF NOT EXISTS orders (
  order_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  tier TEXT NOT NULL,
  status TEXT NOT NULL,
  provider_events TEXT
);

CREATE TABLE IF NOT EXISTS plans (
  account_id TEXT PRIMARY KEY,
  tier TEXT NOT NULL,
  renews_at INTEGER,
  pack_credits INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS usage_counters (
  period TEXT NOT NULL,
  account_id TEXT NOT NULL,
  cloud_renders INTEGER DEFAULT 0,
  browser_generations INTEGER DEFAULT 0,
  PRIMARY KEY (period, account_id)
);
CREATE INDEX IF NOT EXISTS idx_usage_period_account ON usage_counters(period, account_id);

-- The rendered audio travels with the row: audio_b64 holds the MP3 bytes
-- (base64) for a ~60 s render, audio_url the path the buyer fetches it from.
CREATE TABLE IF NOT EXISTS renders (
  render_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  status TEXT NOT NULL,
  name TEXT,
  style TEXT,
  language TEXT,
  audio_url TEXT,
  audio_b64 TEXT,
  created_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_renders_account ON renders(account_id, created_at);

-- Webhook idempotency: every applied provider event id, once.
CREATE TABLE IF NOT EXISTS provider_events (
  event_id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);
