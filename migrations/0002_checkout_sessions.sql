-- Checkout session map: the Worker seeds it when it creates a hosted Waffo
-- checkout, and both the return endpoint (server-side order lookup by our
-- merchant external reference) and the signed webhook mark it granted.
CREATE TABLE IF NOT EXISTS checkout_sessions (
  session_id TEXT PRIMARY KEY,
  external_id TEXT UNIQUE NOT NULL,
  plan_id TEXT NOT NULL,
  user_id TEXT,
  email TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  granted_at TEXT
);
