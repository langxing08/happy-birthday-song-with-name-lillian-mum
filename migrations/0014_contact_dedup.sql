-- Contact POST idempotency: a browser that loses the connection mid-response
-- silently retries the same POST (same body, same dedup key). Without a key
-- the retry counts as a second message: the first one is stored but the page
-- then says "Too many messages", so the visitor believes the message was
-- lost. The key lets the Worker return the original success instead.
ALTER TABLE shipsite_contact_messages ADD COLUMN dedup_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_dedup
  ON shipsite_contact_messages(dedup_key) WHERE dedup_key IS NOT NULL;
