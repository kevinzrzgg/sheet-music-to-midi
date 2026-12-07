-- 0002: quota_counters (anon-cookie or user keyed monthly page counter) and
-- library_index (paid-tier autosave; the bytes live in R2 under LIBRARY).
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
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_library_user ON library_index (user_id, created_at);
