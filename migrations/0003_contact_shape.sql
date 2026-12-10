-- Contact messages: the row also carries who wrote it, from which page, and
-- the whole payload, so the owner's inbox can show each message in full.
ALTER TABLE shipsite_contact_messages ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE shipsite_contact_messages ADD COLUMN path TEXT NOT NULL DEFAULT '';
ALTER TABLE shipsite_contact_messages ADD COLUMN payload TEXT NOT NULL DEFAULT '{}';
