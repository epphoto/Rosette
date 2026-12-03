-- Pre-launch waiting list. One row per email address (stored lowercase).
-- role: what the person shoots (video, photo, both or blank). source: where they came from (?ref= or utm_source).
CREATE TABLE waitlist (
  email TEXT PRIMARY KEY,
  role TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  created BIGINT NOT NULL
);
CREATE INDEX waitlist_created ON waitlist(created);
