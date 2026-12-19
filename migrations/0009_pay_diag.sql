-- Checkout-failure diagnosis: one stored row (key/value) the owner can read
-- back over GET /api/pay/diag after the fact — the Worker's console log is
-- not retrievable, but the failed session's status, response body and request
-- payload are. Holds no secrets.
CREATE TABLE IF NOT EXISTS shipsite_pay_diag (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
