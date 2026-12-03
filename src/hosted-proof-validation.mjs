import assert from 'node:assert/strict';
import { sha256 } from './evidence.mjs';

export function validateHostedProof({ probe, probeBytes, audit, run, sourceCommit }) {
  assert.equal(run.status, 'completed', 'GitHub Actions run is not complete.');
  assert.equal(run.head_sha, probe.workflowCommit ?? probe.sourceCommit, 'CI commit does not match the report.');
  assert.equal(probe.schemaVersion, 1);
  assert(typeof probe.passed === 'boolean' && Array.isArray(probe.results) && probe.results.length >= 2
    && probe.results.length === probe.rounds, 'Hosted probe is incomplete.');
  assert(probe.results.every(round => typeof round.key === 'string' && typeof round.success === 'boolean'
    && Array.isArray(round.concurrent) && round.concurrent.length === 2), 'Hosted probe has malformed rounds.');
  assert.equal(probe.passed, probe.results.every(round => round.success), 'Probe summary contradicts its rounds.');
  assert.equal(probe.environment.sourceCommit, sourceCommit);
  if (!audit) return;
  assert.equal(audit.schemaVersion, 1);
  assert(Array.isArray(audit.results) && audit.results.every(row => typeof row.idempotency_key === 'string'
    && Number.isInteger(row.count) && row.count >= 0), 'Independent D1 audit is malformed.');
  assert.equal(audit.allCountsOne, audit.results.length === probe.results.length
    && audit.results.every(row => row.count === 1), 'D1 summary contradicts its rows.');
  assert.equal(audit.probeSha256, sha256(probeBytes).slice(2));
  assert.deepEqual(new Set(audit.results.map(row => row.idempotency_key)), new Set(probe.results.map(round => round.key)));
  assert.equal(audit.sourceCommit, sourceCommit);
}
