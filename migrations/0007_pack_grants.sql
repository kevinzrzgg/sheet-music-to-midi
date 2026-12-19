-- Page packs: pages bought once, credited on grant, spent only after the
-- subscription's monthly pages run out. Separate accounting from the monthly
-- quota_counters, because a pack never expires and buying one must not
-- clobber the subscription tier a buyer already holds.
CREATE TABLE IF NOT EXISTS pack_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  pack_tier TEXT NOT NULL,
  pages INTEGER NOT NULL,
  order_ref TEXT,
  granted_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pack_grants_order
  ON pack_grants(order_ref) WHERE order_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pack_grants_user ON pack_grants(user_id);

CREATE TABLE IF NOT EXISTS pack_usage (
  user_id TEXT PRIMARY KEY,
  pages_used INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);
