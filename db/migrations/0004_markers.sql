-- Chart markers: dated notes a creator pins on the overview's Booked revenue chart (a price change, a launch).
-- day: YYYY-MM-DD in the creator's calendar. label: short text shown on the chart.
CREATE TABLE markers (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES workspaces(id),
  day TEXT NOT NULL, label TEXT NOT NULL,
  created BIGINT NOT NULL
);
CREATE INDEX markers_owner ON markers(owner, day);
