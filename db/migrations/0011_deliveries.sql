-- deliveries: the first time each gallery was published, kept as a historical event. Not tied to the project row, so
-- deleting a project (to clear old media) doesn't change "Galleries published" for a period that already happened.
CREATE TABLE deliveries (
  project TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  delivered_at BIGINT NOT NULL
);
CREATE INDEX deliveries_owner ON deliveries(owner, delivered_at);
INSERT INTO deliveries(project,owner,delivered_at) SELECT id,owner,delivered_at FROM projects WHERE delivered_at IS NOT NULL;
