-- A contact message is addressed by its own id: "msg_" + 16 hex (what the
-- Worker inserts), not by a row number.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages_new (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  payload TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO shipsite_contact_messages_new (id, name, email, message, path, payload, created_at)
  SELECT 'msg_' || lower(hex(randomblob(8))), name, email, message, path, payload, created_at
  FROM shipsite_contact_messages;
DROP TABLE shipsite_contact_messages;
ALTER TABLE shipsite_contact_messages_new RENAME TO shipsite_contact_messages;
CREATE INDEX IF NOT EXISTS idx_contact_created ON shipsite_contact_messages(created_at);
