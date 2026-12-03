import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getAdjudication } from '../compat/studio-next/read-adjudication.mjs';
import { deployments, mapDecision } from '../app/assessment.mjs';
import { sha256 } from '../src/evidence.mjs';

const [jobPath, recordPath, ...extra] = process.argv.slice(2);
if (!jobPath || !recordPath || extra.length) {
  throw new Error('Usage: node scripts/verify-hosted-order-adjudication.mjs <job.json> <result.json>');
}
const [job, record] = await Promise.all([jobPath, recordPath].map(async path => JSON.parse(await readFile(path, 'utf8'))));
const snapshot = JSON.parse(job.snapshot.canonical);
assert.equal(sha256(job.snapshot.canonical), job.snapshot.hash);
assert.equal(job.inputHash, sha256(job.canonicalInput));
assert.equal(record.inputHash, job.inputHash);
assert.equal(record.snapshotHash, job.snapshot.hash);
assert.equal(record.sourceCommit, job.sourceCommit);
assert.equal(record.evidenceCommit, job.evidenceCommit);
assert.equal(record.ciRun, job.ciRun);
assert.equal(record.scope, job.scope);

for (const item of snapshot.evidence) {
  assert(item.reference.startsWith('https://raw.githubusercontent.com/'));
  assert(item.reference.includes(`/${job.evidenceCommit}/`));
  const response = await fetch(item.reference, { signal: AbortSignal.timeout(15000) });
  assert(response.ok, `Evidence is unavailable: ${item.reference}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert(bytes.length <= 12000, `Evidence exceeds the assessment limit: ${item.reference}`);
  assert.equal(sha256(bytes), item.contentHash, `Evidence bytes changed: ${item.reference}`);
}

const proof = await getAdjudication({ address: deployments.supervisor, signer: deployments.signer,
  transactionId: record.transactionId, canonicalInput: job.canonicalInput });
assert.equal(proof.receipt.statusName, 'FINALIZED');
assert.equal(proof.inputHash, job.inputHash);
assert.deepEqual(proof.decision, record.decision);
assert.deepEqual(new Set(proof.input.evidenceReferences), new Set(snapshot.evidence.map(item => item.reference)));
const mapped = mapDecision(proof.decision, { version: { terms: { criteria: job.criteria } } }, snapshot.evidence);
assert.deepEqual(mapped, record.mapped);
console.log(JSON.stringify({ transactionId: record.transactionId, verdict: proof.decision.verdict,
  outcome: mapped.outcome, findings: mapped.findings.map(item => ({ criterion: item.criterion, result: item.result })),
  scope: job.scope }));
