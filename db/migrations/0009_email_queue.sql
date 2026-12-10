-- Gallery emails go through a queue, so a provider outage delays an email instead of losing it.
-- status: queued (waiting, or waiting to retry when attempts > 0), sent, failed (gave up after the last retry),
-- skipped (no longer worth sending, e.g. a closing reminder for a gallery that has since closed).
-- message: the email as JSON (to, subject, html, text, fromName, replyTo). lease: a worker is sending it until then.
CREATE TABLE emails (
  id TEXT PRIMARY KEY,
  project TEXT REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, recipient TEXT NOT NULL, message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0,
  next_at BIGINT NOT NULL, lease BIGINT NOT NULL DEFAULT 0, last_error TEXT NOT NULL DEFAULT '',
  created BIGINT NOT NULL, sent_at BIGINT
);
CREATE INDEX emails_due ON emails(status, next_at);
CREATE INDEX emails_project ON emails(project, created);
