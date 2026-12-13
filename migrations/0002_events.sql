-- The kit's funnel events (page_view, task_start, task_complete, cta_click):
-- aggregate counts for the owner's Studio. Consent-mode rows carry the visit
-- id (sid); aggregate rows keep it empty, so nothing identifies a visitor.
-- Rows are swept by the Worker when they pass 90 days.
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
