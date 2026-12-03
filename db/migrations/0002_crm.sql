-- CRM: clients, contacts, opportunities, activity history and follow-ups.
-- Every row carries owner (the workspace) so each read and write can be scoped to it.
-- Money is stored as integer minor units (cents) plus an ISO currency code.
CREATE TABLE clients (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES workspaces(id),
  kind TEXT NOT NULL DEFAULT 'company', name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  created BIGINT NOT NULL, updated BIGINT NOT NULL
);
CREATE INDEX clients_owner ON clients(owner, updated);

CREATE TABLE contacts (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES workspaces(id),
  client TEXT NOT NULL REFERENCES clients(id),
  name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT '',
  created BIGINT NOT NULL
);
CREATE INDEX contacts_client ON contacts(client);
CREATE UNIQUE INDEX contacts_owner_email ON contacts(owner, email) WHERE email <> '';

CREATE TABLE opportunities (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES workspaces(id),
  client TEXT NOT NULL REFERENCES clients(id), contact TEXT REFERENCES contacts(id),
  title TEXT NOT NULL, service TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  value_cents BIGINT NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'USD',
  shoot_date TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'new', reopen_stage TEXT NOT NULL DEFAULT '', lost_reason TEXT NOT NULL DEFAULT '',
  project TEXT UNIQUE REFERENCES projects(id), booked_at BIGINT,
  created BIGINT NOT NULL, updated BIGINT NOT NULL
);
CREATE INDEX opportunities_owner ON opportunities(owner, stage, updated);
CREATE INDEX opportunities_client ON opportunities(client);

CREATE TABLE activities (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES workspaces(id),
  client TEXT NOT NULL REFERENCES clients(id), opportunity TEXT REFERENCES opportunities(id),
  kind TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', author TEXT NOT NULL, author_name TEXT NOT NULL DEFAULT '',
  created BIGINT NOT NULL
);
CREATE INDEX activities_client ON activities(client, created);
CREATE INDEX activities_opportunity ON activities(opportunity, created);

CREATE TABLE followups (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES workspaces(id),
  client TEXT NOT NULL REFERENCES clients(id), opportunity TEXT REFERENCES opportunities(id),
  action TEXT NOT NULL, due TEXT NOT NULL, done_at BIGINT,
  created BIGINT NOT NULL, updated BIGINT NOT NULL
);
CREATE INDEX followups_owner ON followups(owner, done_at, due);
CREATE INDEX followups_client ON followups(client);

-- Projects keep their free-text client name; client_id links them to a CRM client.
ALTER TABLE projects ADD COLUMN client_id TEXT REFERENCES clients(id);
CREATE INDEX projects_client ON projects(owner, client_id);
