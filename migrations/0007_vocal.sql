-- The paid studio-vocal render (2026-12 pricing contract): per-buyer render
-- credits on plans, and the fal queue bookkeeping + the once-only credit
-- charge guard on renders. Legacy tiers keep their columns untouched.
ALTER TABLE plans ADD COLUMN vocal_credits INTEGER DEFAULT 0;
ALTER TABLE renders ADD COLUMN fal_request_id TEXT DEFAULT '';
ALTER TABLE renders ADD COLUMN fal_status_url TEXT DEFAULT '';
ALTER TABLE renders ADD COLUMN fal_response_url TEXT DEFAULT '';
ALTER TABLE renders ADD COLUMN settled_at TEXT;
ALTER TABLE renders ADD COLUMN credit_charged INTEGER DEFAULT 0;
