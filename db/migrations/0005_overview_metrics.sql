-- Overview metrics.
-- delivered_at: when a project's gallery was first published, so "Jobs completed" can count deliveries per period.
-- Galleries already live get their last update time, the closest record there is.
ALTER TABLE projects ADD COLUMN delivered_at BIGINT;
UPDATE projects SET delivered_at=updated WHERE live IS NOT NULL;
CREATE INDEX projects_delivered ON projects(owner, delivered_at);
-- overview_widgets: the metrics a creator chose to show on the Studio overview, as a JSON list ('' = the default set).
ALTER TABLE workspaces ADD COLUMN overview_widgets TEXT NOT NULL DEFAULT '';
