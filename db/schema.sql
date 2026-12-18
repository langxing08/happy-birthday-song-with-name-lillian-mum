-- Happy Birthday Song with Name: the site Worker's D1 schema.
-- The same tables migrations/0001_contact.sql through 0007_vocal.sql create,
-- rendered as one file so a fresh database can be set up at once. Keep it in
-- step with migrations/: every statement here matches a migration (0007's
-- ALTER TABLE statements are folded into the CREATE TABLE columns).

-- 0001_contact: the contact form's message store (backend contract:
-- POST /api/_site/contact writes here; the owner reads the inbox in Studio).
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  ip_hash TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contact_created_at ON shipsite_contact_messages (created_at);

-- 0002_events: privacy-preserving first-party analytics (aggregate mode rows).
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  props TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL,
  sid TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS shipsite_events_occurred_at ON shipsite_events (occurred_at);
CREATE INDEX IF NOT EXISTS shipsite_events_sid ON shipsite_events (sid);

-- 0003_pay + 0004_pay: one row per purchase (the buyer cookie names the order
-- by its hashed token, so a guest buyer keeps their grant on any device that
-- carries the cookie); shipsite_applied_events keeps provider event ids so
-- every webhook event is applied exactly once.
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

-- 0005_backend: sign-in sessions, the per-account plan row, metering counters
-- and the vocal-render bookkeeping (0007's columns folded in).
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
  pack_credits INTEGER DEFAULT 0,
  vocal_credits INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS usage_counters (
  period TEXT NOT NULL,
  account_id TEXT NOT NULL,
  cloud_renders INTEGER DEFAULT 0,
  browser_generations INTEGER DEFAULT 0,
  PRIMARY KEY (period, account_id)
);
CREATE INDEX IF NOT EXISTS idx_usage_period_account ON usage_counters(period, account_id);

-- The vocal render bookkeeping: one row per fal.ai queue job, audio delivered
-- to R2 (RENDER_AUDIO) with audio_url pointing at /api/render/song/:id/audio;
-- credit_charged + settled_at are the once-only credit charge guard at
-- delivery. audio_b64 holds only small legacy rows (D1 row limit 2 MB).
CREATE TABLE IF NOT EXISTS renders (
  render_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  status TEXT NOT NULL,
  name TEXT,
  style TEXT,
  language TEXT,
  audio_url TEXT,
  audio_b64 TEXT,
  created_at TEXT,
  fal_request_id TEXT DEFAULT '',
  fal_status_url TEXT DEFAULT '',
  fal_response_url TEXT DEFAULT '',
  settled_at TEXT,
  credit_charged INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_renders_account ON renders(account_id, created_at);

-- Webhook idempotency: every applied provider event id, once.
CREATE TABLE IF NOT EXISTS provider_events (
  event_id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

-- 0006_generate: the metered lane's counters (one row per buyer identity and
-- period: a calendar month for legacy subscriptions, the literal "lifetime"
-- bucket for credit tiers whose credits never expire) and each written lyric
-- sheet for the caller's own history.
CREATE TABLE IF NOT EXISTS usage_quota (
  visitor_key TEXT NOT NULL,
  user_id TEXT,
  metered_units_used INTEGER NOT NULL DEFAULT 0,
  period_start TEXT NOT NULL,
  PRIMARY KEY (visitor_key, period_start)
);

CREATE TABLE IF NOT EXISTS generations (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  name TEXT,
  occasion TEXT,
  style TEXT,
  lyrics TEXT,
  created_at INTEGER
);

CREATE INDEX IF NOT EXISTS generations_by_user ON generations (user_id, created_at);
