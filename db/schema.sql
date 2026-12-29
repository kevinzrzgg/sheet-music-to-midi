-- Sheet Music to MIDI — full schema (D1).
-- Faithful merge of migrations/0001_init.sql … 0009_cloud_jobs.sql final
-- shapes: fresh databases (QA smoke seeds) run only this file, so every
-- table and index an /api route reads must appear here. Apply migrations/
-- for existing databases; this file is safe to run whole.
-- The two "idx_library_user" names in the older migrations collide (SQLite
-- index names are database-wide, so the second one is a silent no-op); the
-- merge gives each table its own index name.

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

-- Webhooks are delivered at-least-once: remember what was applied.
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Monthly page-conversion ledger per signed-in account (legacy shape, kept).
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

-- 0002: quota_counters (anon-cookie or user keyed monthly page counter) and
-- library_index (paid-tier autosave; the bytes live in R2 under LIBRARY,
-- 0004 adds the inline base64 copy for accounts without R2).
CREATE TABLE IF NOT EXISTS quota_counters (
  subject TEXT NOT NULL,
  period TEXT NOT NULL,
  pages_used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (subject, period)
);
CREATE TABLE IF NOT EXISTS library_index (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  content_b64 TEXT,
  created_at TEXT NOT NULL
);

-- 0002 (checkout): the Worker seeds it when it creates a hosted payment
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

-- 0005/0006: contact messages rebuilt on a text id, with who wrote it, from
-- which page, the whole payload, and the sender's ip / user agent for spam
-- triage.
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

-- 0003: platform event tracking, one row per event the client beacon sends
-- (POST /api/_site/events).
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '/',
  props TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL,
  sid TEXT NOT NULL DEFAULT ''
);

-- 0007: page packs — pages bought once, credited on grant, spent only after
-- the subscription's monthly pages run out. Separate accounting from the
-- monthly quota_counters, because a pack never expires and buying one must
-- not clobber the subscription tier a buyer already holds.
CREATE TABLE IF NOT EXISTS pack_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  pack_tier TEXT NOT NULL,
  pages INTEGER NOT NULL,
  order_ref TEXT,
  granted_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pack_usage (
  user_id TEXT PRIMARY KEY,
  pages_used INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);

-- 0008: Google sign-in state, one row per attempt: the browser proof the
-- state is bound to, where sign-in returns to, and the pending plan. Rows
-- expire after 600s and are consumed atomically before the token exchange.
CREATE TABLE IF NOT EXISTS shipsite_oauth_states (
  state TEXT PRIMARY KEY,
  proof TEXT NOT NULL,
  return_to TEXT NOT NULL DEFAULT '/',
  plan TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- 0009: cloud_jobs — one row per queued high-accuracy cloud recognition
-- (POST /api/convert/cloud, paid tiers only; the free plan's product is the
-- in-browser engine). Polled via GET /api/convert/cloud?job=<id>.
CREATE TABLE IF NOT EXISTS cloud_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL DEFAULT 'application/pdf',
  pages INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'queued',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_orders_user ON shipsite_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_library_user ON library_items(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_library_index_user ON library_index (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_contact_created ON shipsite_contact_messages(created_at);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_time ON shipsite_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_pack_grants_order ON pack_grants(order_ref) WHERE order_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pack_grants_user ON pack_grants(user_id);
CREATE INDEX IF NOT EXISTS idx_cloud_jobs_user ON cloud_jobs (user_id, created_at);
