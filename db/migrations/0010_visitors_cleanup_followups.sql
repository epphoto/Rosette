-- hearts become per visitor: each browser opening a gallery link keeps its own loved photos, so two people sharing a
-- link can't remove each other's picks. visitor is a random id the browser keeps; '' marks hearts made before this,
-- which the creator still sees but no visitor owns.
CREATE TABLE hearts_by_visitor (
  project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  asset TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  visitor TEXT NOT NULL DEFAULT '',
  created BIGINT NOT NULL,
  PRIMARY KEY (project, asset, visitor)
);
INSERT INTO hearts_by_visitor(project,asset,visitor,created) SELECT project,asset,'',created FROM hearts;
DROP TABLE hearts;
ALTER TABLE hearts_by_visitor RENAME TO hearts;
CREATE INDEX hearts_visitor ON hearts(project, visitor);

-- storage_cleanup: stored objects (and unfinished multipart uploads) whose deletion failed. The worker retries them,
-- so a storage outage during a delete doesn't leave files behind that are still billed.
CREATE TABLE storage_cleanup (
  id TEXT PRIMARY KEY,
  object_key TEXT NOT NULL,
  upload_id TEXT NOT NULL DEFAULT '',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_at BIGINT NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  created BIGINT NOT NULL
);
CREATE INDEX storage_cleanup_due ON storage_cleanup(next_at);

-- closed_reason: 'lost' when a follow-up was closed because its job was marked lost (reopening the job restores it).
ALTER TABLE followups ADD COLUMN closed_reason TEXT NOT NULL DEFAULT '';
