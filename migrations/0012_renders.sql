-- 0012_renders.sql — the 2026-12-22 backend contract's custom-lyrics render
-- store. The renders table (0005, the earlier $3.99 unlock's lane) keeps its
-- rows untouched; this migration adds the columns the new /api/renders
-- routes read and the indexes they scan. The contract's `id` column mirrors
-- the table's primary key for new rows; the older rows leave it NULL.

ALTER TABLE renders ADD COLUMN id TEXT;
ALTER TABLE renders ADD COLUMN account_email TEXT;
ALTER TABLE renders ADD COLUMN recipient_name TEXT;
ALTER TABLE renders ADD COLUMN lyrics_hash TEXT;
ALTER TABLE renders ADD COLUMN provider_job_id TEXT;
ALTER TABLE renders ADD COLUMN idempotency_key TEXT;

CREATE INDEX IF NOT EXISTS idx_renders_account_email ON renders (account_email, created_at);
CREATE INDEX IF NOT EXISTS idx_renders_idempotency ON renders (idempotency_key);
