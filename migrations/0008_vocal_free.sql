-- Free sung preview lane: one real fal.ai ACE-Step render per
-- name × style × language, cached and re-served free; per-IP daily cap.
CREATE TABLE IF NOT EXISTS vocal_previews (
  cache_key TEXT PRIMARY KEY,
  audio_key TEXT NOT NULL,
  lyric_lines TEXT NOT NULL,
  line_fractions TEXT NOT NULL,
  duration_ms INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS vocal_jobs (
  vocal_id TEXT PRIMARY KEY,
  cache_key TEXT NOT NULL,
  name TEXT NOT NULL,
  style TEXT NOT NULL,
  language TEXT NOT NULL,
  status TEXT NOT NULL,
  fal_request_id TEXT,
  fal_status_url TEXT,
  fal_response_url TEXT,
  audio_key TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  settled_at TEXT
);

CREATE TABLE IF NOT EXISTS vocal_ip_limits (
  ip TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip, day)
);
