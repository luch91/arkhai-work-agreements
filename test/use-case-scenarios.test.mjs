import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { mapDecision } from '../app/assessment.mjs';
import { RequestError } from '../app/domain.mjs';
import { paymentIntent } from '../app/payment.mjs';
import { freezeDisputeEvidence, sha256, verifyDisputeEvidence } from '../src/evidence.mjs';

const deficient = JSON.parse(readFileSync(new URL('../compat/studio-next/evidence/deficient-fix.json', import.meta.url)));
const report = JSON.stringify(deficient.fixture);
const reference = 'https://raw.githubusercontent.com/luch91/arkhai-work-agreements/c325ec69f6e3b41fe3a5107592b0d498d7de1fd4/compat/studio-next/evidence/deficient-fix.json';
const manifest = [{ id: 'deficient-report', reference, contentHash: sha256(report) }];
const criteria = [
  'Sequential same-key requests resolve to one order.',
  'Concurrent same-key requests resolve to one order.',
  'Different keys create distinct orders.',
  'Failure and recovery are covered.',
  'Compatibility obligations are preserved.',
];
const finding = (criterion, result, text, references = [reference]) => ({
  criterion, result, finding: text, evidence_references: references,
  limitation: 'Pinned deterministic SQLite fixture on Node.js 24; no production order API was exercised.',
});
const findings = [
  finding(1, 'met', 'Sequential retries returned order 1 and persisted one order.'),
  finding(2, 'unmet', 'Two overlapping requests returned different order IDs and persisted two orders.'),
  finding(3, 'uncertain', 'The deficient report does not exercise distinct keys.'),
  finding(4, 'uncertain', 'The deficient report does not exercise recovery after failure.'),
  finding(5, 'uncertain', 'The deficient report does not establish compatibility.'),
];
const result = (verdict, evidenceFindings = findings) => ({ verdict, reason: deficient.decision.reason,
  evidence_findings: evidenceFindings });

test('deficient fixture produces NOT_FULFILLED and exposes only expiry reclaim', () => {
  assert.equal(deficient.fixture.sequentialPersisted, 1);
  assert.equal(deficient.fixture.overlappingPersisted, 2);
  assert.notEqual(deficient.fixture.overlapping[0].orderId, deficient.fixture.overlapping[1].orderId);
  assert.equal(sha256(report), `0x${deficient.reportSha256}`);

  const agreement = { payer: '0x0000000000000000000000000000000000000001',
    fulfiller: '0x0000000000000000000000000000000000000002',
    oracle: '0x0000000000000000000000000000000000000003', state: 'refund_ready',
    version: { terms: { criteria, expiry: '2026-01-01T00:00:00.000Z', disputeProcedure: 'Frozen evidence review.' },
      canonical: '{"fixture":"deficient"}' }, escrow: { uid: `0x${'1'.repeat(64)}` },
    fulfilment: { uid: `0x${'2'.repeat(64)}` } };
  const decision = mapDecision(result('reject'), agreement, manifest);
  assert.equal(decision.outcome, 'NOT_FULFILLED');
  assert.equal(decision.findings[1].evidence[0].contentHash, manifest[0].contentHash);
  assert.equal(paymentIntent(agreement, agreement.payer, 'refund').step, 'refund');
  assert.throws(() => paymentIntent(agreement, agreement.oracle, 'arbitrate'), RequestError);
  assert.throws(() => paymentIntent(agreement, agreement.fulfiller, 'collect'), RequestError);
});

test('conflicting pass and failure findings fail closed against the same pinned report', () => {
  const agreement = { version: { terms: { criteria } } };
  const contradictory = mapDecision(result('approve'), agreement, manifest);
  assert.equal(contradictory.outcome, 'INDETERMINATE');
  assert.equal(contradictory.chainOutcome, 'FULFILLED');
  assert.equal(contradictory.findings[1].result, 'unmet');
});

test('tampered hashes, substituted citations and cross-agreement replay cannot authorise settlement', () => {
  const evidence = { id: manifest[0].id, reference, mediaType: 'application/json', contentHash: manifest[0].contentHash,
    submittedBy: 'agent:fulfiller', submittedAt: '2026-11-25T00:00:00.000Z', source: 'Pinned deficient report',
    commitSha: deficient.fixture.revision, verificationStatus: 'verified' };
  const dispute = { agreementId: 'deficient-case', agreementVersion: 1, termsHash: sha256('terms'),
    escrowUid: `0x${'1'.repeat(64)}`, fulfilmentUid: `0x${'2'.repeat(64)}`, fulfilmentHash: sha256('fulfilment'),
    disputeId: 'deficient-dispute', objection: 'Concurrent retries duplicated an order.',
    response: 'The sequential report passed.', evidence: [evidence] };
  const frozen = freezeDisputeEvidence(dispute);
  assert.throws(() => verifyDisputeEvidence(frozen.canonical, frozen.hash, { ...dispute, agreementId: 'replay-case' }),
    /wrong agreementId/);
  const tampered = freezeDisputeEvidence({ ...dispute, evidence: [{ ...evidence, contentHash: sha256('changed report') }] });
  assert.throws(() => verifyDisputeEvidence(tampered.canonical, frozen.hash, dispute), /bytes or digest/);

  const substituted = findings.map((item, index) => index === 1
    ? { ...item, evidence_references: ['https://raw.githubusercontent.com/example/substituted/report.json'] } : item);
  assert.equal(mapDecision(result('reject', substituted), { version: { terms: { criteria } } }, manifest).outcome,
    'INDETERMINATE');
});
