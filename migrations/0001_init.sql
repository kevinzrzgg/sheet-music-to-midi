-- Sheet Music to MIDI — initial schema (D1).
-- Users arrive through Google sign-in; the tool itself runs in the visitor's
-- browser and needs no account, so this schema serves sign-in, paid plans,
-- the conversion quota ledger, the saved library and the contact form.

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
