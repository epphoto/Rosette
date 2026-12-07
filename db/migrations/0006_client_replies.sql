-- Client replies and gallery expiry.
-- hearts: the photos a client loved in a delivered gallery (one row per photo; anyone with the link shares one set).
CREATE TABLE hearts (
  project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  asset TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  created BIGINT NOT NULL,
  PRIMARY KEY (project, asset)
);
-- notes: one-tap thank-yous from the end of a gallery. reaction is a fixed key; message and name are optional.
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  reaction TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '',
  created BIGINT NOT NULL
);
CREATE INDEX notes_project ON notes(project, created);
-- expires_at: when the client link stops working (ms; NULL = never). expires_day: the date the creator picked, for display.
-- reminder_email: who gets the "closing soon" emails ('' = the linked CRM client's email). reminded: 0 none, 1 week-out sent, 2 last-day sent.
-- notified_at: the last time the creator was emailed about new hearts and notes.
ALTER TABLE projects ADD COLUMN expires_at BIGINT;
ALTER TABLE projects ADD COLUMN expires_day TEXT NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN reminder_email TEXT NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN notified_at BIGINT NOT NULL DEFAULT 0;
CREATE INDEX projects_expiry ON projects(expires_at);
