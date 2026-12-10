-- Sheet Music to MIDI — full schema (D1).
-- Idempotent merge of migrations/0001_init.sql, 0002_indexes.sql and
-- 0003_events.sql: fresh databases (QA smoke seeds) run only this file,
-- so every table and index an /api route reads must appear here.
-- Apply migrations/ for existing databases; this file is safe to run whole.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  google_sub TEXT UNIQUE,
  email TEXT,
  name TEXT,
  picture TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);

-- One row per visitor account and the plan they currently hold.
CREATE TABLE IF NOT EXISTS shipsite_plans (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tier TEXT NOT NULL DEFAULT 'free',
  status TEXT NOT NULL DEFAULT 'active',
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One row per completed payment event, with the USD amount paid or refunded.
CREATE TABLE IF NOT EXISTS shipsite_orders (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  stripe_event_id TEXT UNIQUE,
  kind TEXT NOT NULL,             -- 'purchase' | 'refund'
  tier TEXT,
  amount_usd REAL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Stripe webhooks are delivered at-least-once: remember what was applied.
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 0002: quota_counters (anon-cookie or user keyed monthly page counter) and
-- library_index (paid-tier R2 library listing).
CREATE TABLE IF NOT EXISTS quota_counters (
  subject TEXT NOT NULL,
  period TEXT NOT NULL,
  pages_used INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (subject, period)
);
CREATE TABLE IF NOT EXISTS library_index (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  title TEXT NOT NULL,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  r2_key TEXT NOT NULL,
  content_b64 TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_library_subject ON library_index (subject, created_at DESC);

-- Monthly page-conversion ledger per signed-in account.
CREATE TABLE IF NOT EXISTS usage_counters (
  user_id TEXT NOT NULL,
  month TEXT NOT NULL,            -- 'YYYY-MM'
  pages INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, month)
);

-- Saved conversions (paid plans). When the account has no R2 bucket bound
-- the rendered score, MIDI and MusicXML are kept inline as base64; they are
-- small (a few pages of sheet music), so D1 holds them comfortably.
CREATE TABLE IF NOT EXISTS library_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  source_name TEXT,
  pages INTEGER NOT NULL DEFAULT 1,
  notes_count INTEGER NOT NULL DEFAULT 0,
  fifths INTEGER NOT NULL DEFAULT 0,
  data_score TEXT,
  data_midi TEXT,
  data_musicxml TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  payload TEXT NOT NULL DEFAULT '{}',
  ip TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Platform event tracking: one row per event the client beacon sends
-- (POST /api/_site/events).
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '/',
  props TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL,
  sid TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_orders_user ON shipsite_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_library_user ON library_items(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_contact_created ON shipsite_contact_messages(created_at);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_time ON shipsite_events (occurred_at DESC);
