import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { captureTimeoutTrial } from '../fixtures/order-service/timeout-recovery.mjs';
import { bindCounselCase } from '../src/adjudication-case.mjs';
import { freezeDisputeEvidence, freezeDisputeOpening, sha256 } from '../src/evidence.mjs';
import { deployments, mapDecision } from '../app/assessment.mjs';
import { getAdjudication } from '../compat/studio-next/read-adjudication.mjs';
import profile from '../compat/studio-next/profiles/counsel-fee-profile.json' with { type: 'json' };

const root = fileURLToPath(new URL('../', import.meta.url));
const reportsPath = 'compat/studio-next/evidence/timeout-dispute';
const filenames = ['gateway-report.json', 'bound-trace.json', 'unattributed-trace.json'];
const fixtureFiles = ['fixtures/order-service/timeout-recovery.mjs', 'fixtures/order-service/api.mjs',
  'fixtures/order-service/orders.mjs', 'scripts/timeout-dispute.mjs', 'src/evidence.mjs'];
const criteria = [
  'After an order has been durably written but its response is lost, resubmitting the same idempotency key and payload to the submitted revision must return the original order ID and leave exactly one stored order.',
  'A different idempotency key may create a new order even when the payload is identical. Payload equality alone does not establish that a request is a replay.',
];
const stringify = value => JSON.stringify(value, null, 2) + '\n';
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

async function capture(destination) {
  assert.equal(git('status', '--porcelain', '--', ...fixtureFiles), '', 'Commit the exact harness and fixture before capture.');
  const revision = git('rev-parse', 'HEAD');
  const [before, after, distinct] = await Promise.all([
    captureTimeoutTrial('before-dispatch'),
    captureTimeoutTrial('after-order-write'),
    captureTimeoutTrial('after-write-different-key'),
  ]);
  const metadata = { scope: 'Deterministic local SQLite recovery fixture', node: process.version, fixtureRevision: revision,
    capturedAt: new Date().toISOString(),
    command: 'node scripts/timeout-dispute.mjs capture <directory>' };
  // Drop all client key and revision identifiers in the incomplete export. The
  // durable order observations and response statuses are retained verbatim.
  const anonymize = trial => ({ ...trial, events: trial.events.map(({ requestKey: _key, ...event }) => event) });
  const reports = [
    { ...metadata, submittedBy: 'fulfiller', trial: before, observed: 'One order after retry.' },
    { ...metadata, submittedBy: 'payer', trial: after, distinctKeyControl: distinct },
    { scope: metadata.scope, node: metadata.node, command: metadata.command, submittedBy: 'payer',
      exportLimitation: 'The trace export omits the running revision and both client idempotency keys.',
      trial: anonymize(after), distinctKeyControl: distinct },
  ];
  await mkdir(destination, { recursive: true });
  await Promise.all(reports.map((report, index) => writeFile(join(destination, filenames[index]), stringify(report), { flag: 'wx' })));
  console.log(stringify({ revision, directory: destination, hashes: Object.fromEntries(
    reports.map((report, index) => [filenames[index], sha256(stringify(report))])) }));
}

async function prepare(destination, publishedCommit) {
  assert.match(publishedCommit ?? '', /^[a-f0-9]{40}$/, 'Pass a full published evidence commit SHA.');
  const base = `https://raw.githubusercontent.com/luch91/arkhai-work-agreements/${publishedCommit}/${reportsPath}/`;
  const evidence = {};
  const gateway = JSON.parse(await readFile(join(root, reportsPath, filenames[0]), 'utf8'));
  const recordedAt = gateway.capturedAt;
  for (const [index, name] of filenames.entries()) {
    const response = await fetch(base + name, { signal: AbortSignal.timeout(15_000) });
    assert(response.ok, `${name} is unavailable at the exact evidence commit.`);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert(bytes.length <= 12_000, 'The report exceeds the Counsel evidence limit.');
    const committed = execFileSync('git', ['show', `${publishedCommit}:${reportsPath}/${name}`], { cwd: root });
    assert(bytes.equals(committed), `${name} does not match the committed report bytes.`);
    evidence[name] = { id: name, reference: base + name, mediaType: 'application/json', contentHash: sha256(bytes),
      submittedAt: recordedAt, submittedBy: index === 0 ? 'fixture-fulfiller' : 'fixture-payer',
      source: 'Public commit-pinned fixture report', commitSha: publishedCommit, verificationStatus: 'verified' };
  }
  const expected = { 'bound-trace': 'reject', 'unattributed-trace': 'undetermined' };
  for (const [variant, expectedVerdict] of Object.entries(expected)) {
    const records = [evidence[filenames[0]], evidence[variant + '.json']];
    const fixtureRevision = gateway.fixtureRevision;
    const id = `timeout-recovery-${variant}`;
    const terms = JSON.stringify({ submittedRevision: fixtureRevision, criteria });
    const fulfilment = JSON.stringify({ submittedRevision: fixtureRevision, statement: 'My gateway recovery test returned one order after a timeout. The report supports acceptance.' });
    const binding = { agreementId: id, agreementVersion: 1, disputeId: id, termsHash: sha256(terms),
      fulfilmentHash: sha256(fulfilment), escrowUid: sha256(id + ':synthetic-escrow'), fulfilmentUid: sha256(id + ':synthetic-fulfilment') };
    const objection = 'The gateway trace shows two orders after a timeout. Establish the write boundary, submitted revision, and client key identity before drawing a conclusion.';
    const response = 'The recovery report shows one order. Assess which observations apply to the agreed retry, including whether an identical payload was actually a new order.';
    const opening = freezeDisputeOpening({ ...binding, evidence: records, objection, openedAt: recordedAt });
    const snapshot = freezeDisputeEvidence({ ...binding, evidence: records, objection, response, openingHash: opening.hash });
    const input = bindCounselCase({ canonical: snapshot.canonical, snapshotHash: snapshot.hash,
      expected: { ...binding, openingHash: opening.hash }, terms, fulfilment, evidenceReferences: records.map(item => item.reference) });
    const canonicalInput = JSON.stringify(input);
    const inputHash = sha256(canonicalInput);
    await mkdir(destination, { recursive: true });
    const path = join(destination, variant + '.json');
    await writeFile(path, stringify({ id: `timeout-${inputHash.slice(2)}`, expectedVerdict,
      scope: 'Adjudication-only fixture with synthetic escrow and fulfilment identifiers',
      snapshot, canonicalInput, inputHash, operation: {
        kind: 'write', address: deployments.supervisor, functionName: 'evaluate', payableValue: '0',
        args: [inputHash, input.chainId, input.escrowUid, input.fulfillmentUid, input.demand,
          input.fulfillment, JSON.stringify(input.evidenceReferences), input.policyVersion],
      }, profile }), { flag: 'wx' });
    console.log(stringify({ variant, path, inputHash, expectedVerdict }));
  }
}

async function verify(path, transactionId) {
  assert.match(transactionId ?? '', /^0x[0-9a-f]{64}$/i, 'Pass an existing finalized Studio-dev transaction hash.');
  const job = JSON.parse(await readFile(path, 'utf8'));
  const proof = await getAdjudication({ address: deployments.supervisor, signer: deployments.signer, transactionId,
    canonicalInput: job.canonicalInput });
  assert.equal(proof.inputHash, job.inputHash);
  const snapshot = JSON.parse(job.snapshot.canonical);
  assert.equal(sha256(job.snapshot.canonical), job.snapshot.hash);
  assert.equal(JSON.parse(proof.input.fulfillment).snapshotHash, job.snapshot.hash);
  const review = mapDecision(proof.decision, { version: { terms: { criteria } } }, snapshot.evidence);
  const recovery = review.findings.find(item => item.criterion === 1);
  const matchesExpected = proof.decision.verdict === job.expectedVerdict
    && review.outcome === (job.expectedVerdict === 'reject' ? 'NOT_FULFILLED' : 'INDETERMINATE')
    && recovery?.result === (job.expectedVerdict === 'reject' ? 'unmet' : 'uncertain')
    && proof.input.evidenceReferences.every(url => recovery.evidence.some(item => item.reference === url));
  // The expected verdict is an experiment criterion, never part of the submitted input.
  console.log(stringify({ transactionId, status: proof.receipt.statusName, inputHash: proof.inputHash,
    expected: job.expectedVerdict, actual: proof.decision.verdict, matchesExpected, review }));
  if (!matchesExpected) process.exitCode = 1;
}

const [verb, destination, commit] = process.argv.slice(2);
if (verb === 'capture' && destination && !commit) await capture(destination);
else if (verb === 'prepare' && destination && commit) await prepare(destination, commit);
else if (verb === 'verify' && destination && commit) await verify(destination, commit);
else throw new Error('Usage: node scripts/timeout-dispute.mjs capture <directory> | prepare <directory> <published-evidence-commit> | verify <job-file> <transaction-hash>');
