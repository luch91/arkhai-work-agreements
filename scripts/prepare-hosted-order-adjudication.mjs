import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bindCounselCase } from '../src/adjudication-case.mjs';
import { freezeDisputeEvidence, freezeDisputeOpening, sha256 } from '../src/evidence.mjs';
import { validateHostedProof } from '../src/hosted-proof-validation.mjs';
import { deployments } from '../app/assessment.mjs';
import profile from '../compat/studio-next/profiles/counsel-fee-profile.json' with { type: 'json' };

const root = fileURLToPath(new URL('../', import.meta.url));
const [runId, evidenceCommit, destination, ...extra] = process.argv.slice(2);
if (!/^\d{1,16}$/.test(runId ?? '') || !/^[a-f0-9]{40}$/.test(evidenceCommit ?? '') || !destination || extra.length) {
  throw new Error('Usage: node scripts/prepare-hosted-order-adjudication.mjs <run-id> <published-evidence-commit> <output-job.json>');
}
const git = (...args) => execFileSync('git', ['-c', `safe.directory=${root.replace(/\\/g, '/').replace(/\/$/, '')}`, ...args],
  { cwd: root, encoding: 'utf8' }).trim();
const probePath = `evidence/reference-orders/${runId}-probe.json`;
const auditPath = `evidence/reference-orders/${runId}-d1-audit.json`;
const committedBytes = path => execFileSync('git', ['-c', `safe.directory=${root.replace(/\\/g, '/').replace(/\/$/, '')}`,
  'show', `${evidenceCommit}:${path}`], { cwd: root });
const probeBytes = committedBytes(probePath);
let auditBytes;
try { auditBytes = committedBytes(auditPath); }
catch (error) {
  if (error.status !== 128) throw error;
}
const probe = JSON.parse(probeBytes);
const audit = auditBytes ? JSON.parse(auditBytes) : null;
const runUrl = new URL(probe.ciRun);
const runPath = runUrl.pathname.match(/^\/([^/]+)\/([^/]+)\/actions\/runs\/(\d+)$/);
assert(runUrl.protocol === 'https:' && runUrl.hostname === 'github.com' && runPath?.[3] === runId,
  'Probe CI URL does not identify the requested GitHub run.');
const repository = `${runPath[1]}/${runPath[2]}`;
const sourceCommit = probe.deployedSourceCommit ?? probe.sourceCommit;
assert.match(sourceCommit ?? '', /^[a-f0-9]{40}$/, 'Report has no deployed source commit.');
const runResponse = await fetch(`https://api.github.com/repos/${repository}/actions/runs/${runId}`, {
  headers: { 'user-agent': 'arkhai-work-agreements' }, signal: AbortSignal.timeout(15000),
});
assert(runResponse.ok, 'GitHub Actions run metadata is unavailable.');
const run = await runResponse.json();
validateHostedProof({ probe, probeBytes, audit, run, sourceCommit });
const base = `https://raw.githubusercontent.com/${repository}/${evidenceCommit}/`;
const sourcePath = 'reference-orders/worker.mjs';
const sourceBytes = committedBytes(sourcePath);
const deployedSourceBytes = execFileSync('git', ['-c', `safe.directory=${root.replace(/\\/g, '/').replace(/\/$/, '')}`,
  'show', `${sourceCommit}:${sourcePath}`], { cwd: root });
assert(sourceBytes.equals(deployedSourceBytes), 'Published Worker source differs from the deployed commit.');
const records = [];
const paths = [probePath, ...(audit ? [auditPath] : []), sourcePath];
for (const path of paths) {
  const reference = base + path;
  const response = await fetch(reference, { signal: AbortSignal.timeout(15000) });
  assert(response.ok, `${reference} is unavailable.`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const local = path === probePath ? probeBytes : path === auditPath ? auditBytes : sourceBytes;
  assert(bytes.equals(local), `${reference} does not match local bytes.`);
  assert(bytes.length <= 12000, `${reference} exceeds the evidence limit.`);
  records.push({ id: basename(path), reference, mediaType: path === sourcePath ? 'text/javascript' : 'application/json',
    contentHash: sha256(bytes), submittedBy: path === probePath ? 'agent-fulfiller' : 'agent-payer',
    submittedAt: new Date(path === auditPath ? audit.verifiedAt : probe.collectedAt).toISOString(),
    source: 'Public commit-pinned hosted order evidence', commitSha: evidenceCommit, verificationStatus: 'verified' });
}
const id = `hosted-order-${runId}`;
const criteria = [
  'For the deployed reference orders API, simultaneous requests with the same idempotency key and payload must return one order ID and leave exactly one persisted order.',
  'The submitted evidence must identify the tested deployment and demonstrate that the result came from the hosted API and its authoritative D1 store rather than a local SQLite fixture.',
];
const terms = JSON.stringify({ agreementId: id, version: 1, service: probe.target, deployedSourceCommit: sourceCommit, criteria });
const fulfilment = JSON.stringify({ statement: 'Agent B: I submit the hosted same-key retry report and claim the listed criteria are met. Assess the recorded results and any independent D1 evidence.',
  ciRun: probe.ciRun, deployedSourceCommit: sourceCommit });
const binding = { agreementId: id, agreementVersion: 1, disputeId: id, termsHash: sha256(terms),
  fulfilmentHash: sha256(fulfilment), escrowUid: sha256(id + ':adjudication-only-escrow'),
  fulfilmentUid: sha256(id + ':adjudication-only-fulfilment') };
const objection = 'Agent A: Simultaneous client dispatch alone does not prove server execution overlapped. Judge whether the hosted responses, source constraint and independent D1 row counts satisfy the exact agreement.';
const response = 'Agent B: The report records concurrent requests and a sequential retry for each key. Assess the response bodies, persisted counts, source and timing limitation as submitted.';
const openedAt = new Date(probe.collectedAt).toISOString();
const opening = freezeDisputeOpening({ ...binding, evidence: records, objection, openedAt });
const snapshot = freezeDisputeEvidence({ ...binding, evidence: records, objection, response, openingHash: opening.hash });
const input = bindCounselCase({ canonical: snapshot.canonical, snapshotHash: snapshot.hash,
  expected: { ...binding, openingHash: opening.hash }, terms, fulfilment, evidenceReferences: records.map(record => record.reference) });
const canonicalInput = JSON.stringify(input);
const inputHash = sha256(canonicalInput);
const job = { id: `hosted-order-${inputHash.slice(2, 26)}`, scope: 'Adjudication-only hosted reference API; synthetic escrow and fulfilment identifiers',
  sourceCommit, evidenceCommit, ciRun: probe.ciRun, criteria, opening, snapshot, canonicalInput, inputHash,
  operation: { kind: 'write', address: deployments.supervisor, functionName: 'evaluate', payableValue: '0',
    args: [inputHash, input.chainId, input.escrowUid, input.fulfillmentUid, input.demand, input.fulfillment,
      JSON.stringify(input.evidenceReferences), input.policyVersion] }, profile };
await writeFile(resolve(destination), JSON.stringify(job, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ path: destination, inputHash, snapshotHash: snapshot.hash, evidence: records.map(record => record.reference) }));
