import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freezeDisputeEvidence, sha256, verifyDisputeEvidence } from '../src/evidence.mjs';
import { bindCounselCase } from '../src/adjudication-case.mjs';

const item = {
  id: 'concurrency',
  reference: 'fixture://checked-results/concurrency.json',
  mediaType: 'application/json',
  contentHash: sha256('order test results'),
  submittedBy: 'agent-a',
  submittedAt: '2026-11-20T12:00:00.000Z',
  source: 'local test fixture',
  commitSha: 'a'.repeat(40),
  verificationStatus: 'verified',
};

const dispute = {
  agreementId: 'agreement-1',
  agreementVersion: 1,
  termsHash: sha256('agreed criteria'),
  escrowUid: sha256('escrow'),
  fulfilmentUid: sha256('fulfilment UID'),
  fulfilmentHash: sha256('fulfilment snapshot'),
  disputeId: 'dispute-1',
  objection: 'The sequential tests did not cover overlapping retries.',
  response: 'The submitted CI job covers sequential retries.',
  evidence: [item, { ...item, id: 'ci', contentHash: null, verificationStatus: 'unavailable' }],
};

test('snapshot hashes exact bytes and has stable evidence order', () => {
  const snapshot = freezeDisputeEvidence(dispute);
  const reordered = freezeDisputeEvidence({ ...dispute, evidence: [...dispute.evidence].reverse() });
  assert.deepEqual(reordered, snapshot);
  assert.equal(snapshot.hash, sha256(snapshot.canonical));
  assert.deepEqual(verifyDisputeEvidence(snapshot.canonical, snapshot.hash, dispute)
    .evidence.map(item => item.id), ['ci', 'concurrency']);
});

test('edited statements and cross-agreement replays fail verification', () => {
  const snapshot = freezeDisputeEvidence(dispute);
  const edited = freezeDisputeEvidence({ ...dispute, objection: 'The test scope was incomplete.' });
  assert.throws(() => verifyDisputeEvidence(edited.canonical, snapshot.hash, dispute), /bytes or digest/);
  for (const [field, value] of Object.entries({
    agreementId: 'agreement-2',
    agreementVersion: 2,
    termsHash: sha256('new terms'),
    fulfilmentUid: sha256('another fulfilment UID'),
    escrowUid: sha256('another escrow'),
    disputeId: 'dispute-2',
  })) {
    assert.throws(() => verifyDisputeEvidence(snapshot.canonical, snapshot.hash, { ...dispute, [field]: value }),
      new RegExp(`wrong ${field}`));
  }
  const openingHash = sha256('original opening');
  const linked = freezeDisputeEvidence({ ...dispute, openingHash });
  assert.throws(() => verifyDisputeEvidence(linked.canonical, linked.hash,
    { ...dispute, openingHash: sha256('different opening') }), /wrong openingHash/);
});

test('duplicate IDs and ambiguous evidence provenance are rejected', () => {
  assert.throws(() => freezeDisputeEvidence({ ...dispute, evidence: [item, item] }), /unique/);
  assert.throws(() => freezeDisputeEvidence({ ...dispute, evidence: [{ ...item, commitSha: 'main' }] }), /commit SHA/);
  assert.throws(() => freezeDisputeEvidence({
    ...dispute,
    evidence: [{ ...item, verificationStatus: 'unavailable' }],
  }), /null content hash/);
});

test('prepares the Counsel input using the exact disputed agreement and verified evidence', () => {
  const reference = 'https://evidence.example/repo/commit/concurrency.json';
  const bound = { ...dispute, evidence: [{ ...item, reference }] };
  const { canonical, hash } = freezeDisputeEvidence(bound);
  const request = { canonical, snapshotHash: hash, expected: bound, terms: 'agreed criteria',
    fulfilment: 'fulfilment snapshot', evidenceReferences: [reference] };
  const input = bindCounselCase(request);
  assert.equal(input.escrowUid, bound.escrowUid);
  assert.equal(JSON.parse(input.fulfillment).snapshotHash, hash);
  assert.equal(JSON.parse(input.fulfillment).objection, bound.objection);
  assert.deepEqual(input.evidenceReferences, [reference]);
  assert.throws(() => bindCounselCase({ ...request, terms: 'new terms' }), /do not match/);
  assert.throws(() => bindCounselCase({ ...request, evidenceReferences: [item.reference] }), /verified HTTPS/);
});
