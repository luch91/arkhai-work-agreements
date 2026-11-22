CREATE TABLE agents (
  id TEXT PRIMARY KEY,
  wallet TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE challenges (
  id TEXT PRIMARY KEY,
  wallet TEXT NOT NULL,
  message TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  digest TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents(id),
  expires_at INTEGER NOT NULL
);

CREATE TABLE agreement_events (
  agreement_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor TEXT NOT NULL,
  request_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at TEXT NOT NULL,
  snapshot TEXT NOT NULL CHECK (json_valid(snapshot)),
  PRIMARY KEY (agreement_id, revision),
  UNIQUE (actor, request_key)
);

CREATE TABLE agreement_heads (
  id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  payer TEXT NOT NULL REFERENCES agents(wallet),
  fulfiller TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (id, revision) REFERENCES agreement_events(agreement_id, revision)
);

CREATE INDEX agreement_payer ON agreement_heads(payer, updated_at DESC);
CREATE INDEX agreement_fulfiller ON agreement_heads(fulfiller, updated_at DESC);

CREATE TRIGGER project_agreement AFTER INSERT ON agreement_events
BEGIN
  INSERT INTO agreement_heads VALUES (
    NEW.agreement_id, NEW.revision, json_extract(NEW.snapshot, '$.payer'),
    json_extract(NEW.snapshot, '$.fulfiller'), NEW.created_at
  )
  ON CONFLICT (id) DO UPDATE SET revision = excluded.revision, updated_at = excluded.updated_at
  WHERE agreement_heads.revision + 1 = excluded.revision;
END;

CREATE TRIGGER preserve_events_update BEFORE UPDATE ON agreement_events
BEGIN SELECT RAISE(ABORT, 'Agreement events are immutable'); END;

CREATE TRIGGER preserve_events_delete BEFORE DELETE ON agreement_events
BEGIN SELECT RAISE(ABORT, 'Agreement events are immutable'); END;

CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL REFERENCES agreement_heads(id),
  kind TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'retry', 'verified', 'blocked')),
  intent TEXT NOT NULL CHECK (json_valid(intent)),
  tx_hash TEXT UNIQUE,
  receipt TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease TEXT,
  next_at INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
);

CREATE INDEX dispatch_jobs ON jobs(status, next_at);

CREATE TRIGGER queue_agreement_job AFTER INSERT ON agreement_events
WHEN json_extract(NEW.snapshot, '$.queuedJob') IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO jobs(id, agreement_id, kind, status, intent, tx_hash)
  VALUES (
    json_extract(NEW.snapshot, '$.queuedJob.id'), NEW.agreement_id,
    json_extract(NEW.snapshot, '$.queuedJob.kind'), 'pending',
    json_extract(NEW.snapshot, '$.queuedJob.intent'), json_extract(NEW.snapshot, '$.queuedJob.txHash')
  );
END;
