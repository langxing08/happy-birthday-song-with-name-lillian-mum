-- The 2026-12 backend contract's daily meter: POST /api/song/sample is
-- limited to 2 renders per account per day, counted here (day window in
-- UTC); the free tier's allowance on /api/pay/plan reads the same rows.
CREATE TABLE IF NOT EXISTS usage_counts (
  key TEXT NOT NULL,
  route TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, route, day)
);
