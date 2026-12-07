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
