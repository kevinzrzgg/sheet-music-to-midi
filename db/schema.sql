-- Sheet Music to MIDI — full D1 schema.
-- This file is what a fresh database is seeded from (db/schema.sql); the
-- migrations under migrations/ are its history, applied to preview and
-- production with `npx wrangler d1 migrations apply DB`.
-- The tool itself runs in the visitor's browser and needs no account.

-- shipsite_events: the site's event record (owner-accounts.md "Events").
-- The Worker's POST /api/_site/events writes browser events here with ids
-- "evt_" + 16 hex; the payment webhook handler writes its own funnel events
-- with "evs_" ids. sid stays empty: this site measures in "aggregate" mode.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL,
  sid TEXT
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred ON shipsite_events (occurred_at);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name ON shipsite_events (name, occurred_at);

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
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_orders_user ON shipsite_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_library_user ON library_items(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_contact_created ON shipsite_contact_messages(created_at);
