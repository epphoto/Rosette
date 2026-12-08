-- Shareable inquiry form.
-- inquiry_token: the studio's public form link (/i/<token>), made the first time the creator opens the form settings and kept
-- after that so links already in bios keep working. inquiry_open: 1 takes submissions, 0 is paused.
ALTER TABLE workspaces ADD COLUMN inquiry_token TEXT;
ALTER TABLE workspaces ADD COLUMN inquiry_open INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX workspaces_inquiry_token ON workspaces(inquiry_token);
-- One row per form submission, keyed by a random id the visitor's browser makes when the form loads,
-- so a double-click or a retried request returns the inquiry already made instead of a second one.
CREATE TABLE form_submissions (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES workspaces(id),
  opportunity TEXT REFERENCES opportunities(id) ON DELETE SET NULL,
  created BIGINT NOT NULL
);
CREATE INDEX form_submissions_owner ON form_submissions(owner, created);
