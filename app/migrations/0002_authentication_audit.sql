CREATE TABLE authentication_events (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents(id),
  created_at TEXT NOT NULL
);

CREATE TRIGGER preserve_authentication_update BEFORE UPDATE ON authentication_events
BEGIN SELECT RAISE(ABORT, 'Authentication events are immutable'); END;

CREATE TRIGGER preserve_authentication_delete BEFORE DELETE ON authentication_events
BEGIN SELECT RAISE(ABORT, 'Authentication events are immutable'); END;
