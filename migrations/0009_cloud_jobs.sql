-- 0009: cloud_jobs — one row per queued high-accuracy cloud recognition
-- (POST /api/convert/cloud, paid tiers only; the free plan's product is the
-- in-browser engine). The provider is not connected yet: the route answers
-- 503 omr_provider_not_connected before spending a page until the owner
-- adds OMR_PROVIDER_API_KEY. Jobs are polled via GET /api/convert/cloud?job=
-- (the same usage's follow-up, never a second metered route).
CREATE TABLE IF NOT EXISTS cloud_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL DEFAULT 'application/pdf',
  pages INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'queued',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cloud_jobs_user ON cloud_jobs (user_id, created_at);
