-- Keep the sender's IP and user agent beside the message (spam triage), on the
-- table 0005 rebuilt with a text id.
ALTER TABLE shipsite_contact_messages ADD COLUMN ip TEXT NOT NULL DEFAULT '';
ALTER TABLE shipsite_contact_messages ADD COLUMN user_agent TEXT NOT NULL DEFAULT '';
