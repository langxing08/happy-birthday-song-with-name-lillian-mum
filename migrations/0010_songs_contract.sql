-- The paid-song contract (backend-contract.md): songs carry each render's
-- metadata and lyrics (the fal queue ticket columns let any caller poll the
-- job to delivery; brief_key caches an LLM brief so the same brief never
-- pays twice); usage_counters rate-limits renders (6/min/account).
-- Purchases meter through the existing plans + shipsite_orders tables (the
-- platform's grant of record — no parallel orders table); the legacy grant
-- tables stay: past buyers keep every credit already granted there.
CREATE TABLE IF NOT EXISTS songs (
  song_id TEXT PRIMARY KEY,
  google_sub TEXT,
  tier TEXT,
  name TEXT,
  status TEXT,
  r2_key TEXT,
  lyrics TEXT,
  created_at TEXT,
  brief_key TEXT,
  fal_request_id TEXT,
  fal_status_url TEXT,
  fal_response_url TEXT,
  settled_at TEXT
);
CREATE INDEX IF NOT EXISTS songs_google_idx ON songs(google_sub, created_at);
CREATE INDEX IF NOT EXISTS songs_brief_idx ON songs(brief_key);
CREATE TABLE IF NOT EXISTS usage_counters (
  visitor_key TEXT,
  route TEXT,
  window_start TEXT,
  count INTEGER,
  PRIMARY KEY (visitor_key, route, window_start)
);
