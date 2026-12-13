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
