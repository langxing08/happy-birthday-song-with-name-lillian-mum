-- 0006_generate.sql — the metered cloud lane (the backend contract's tables).
-- usage_quota counts the cloud lyric generations a buyer identity has used:
-- one row per identity and period (a calendar month for Pro and Pro annual,
-- the literal "lifetime" bucket for the pack, whose credits never expire).
-- generations keeps each written lyric sheet for GET /api/generate/history,
-- which returns only the caller's own rows. user_id holds the buyer
-- identity: "acct:<account id>" for a signed-in buyer, the guest buyer's
-- identity string for a buyer-cookie purchase.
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
