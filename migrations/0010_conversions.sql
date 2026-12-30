-- GET /api/conversions lists a signed-in visitor's cloud jobs; note_count is
-- what each finished job recognized.
ALTER TABLE cloud_jobs ADD COLUMN note_count INTEGER;
CREATE INDEX IF NOT EXISTS idx_cloud_jobs_created ON cloud_jobs (user_id, created_at DESC);
