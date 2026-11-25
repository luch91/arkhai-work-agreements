import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeAgreement, RequestError } from '../app/domain.mjs';

const priorHash = `0x${'1'.repeat(64)}`;
const snapshotHash = `0x${'2'.repeat(64)}`;
const oracle = '0x0000000000000000000000000000000000000003';
const agreement = {
  id: '00000000-0000-4000-8000-000000000001', revision: 19, state: 'manual_review', oracle,
  payer: '0x0000000000000000000000000000000000000001',
  fulfiller: '0x0000000000000000000000000000000000000002',
  dispute: { frozen: { hash: snapshotHash } },
  decision: { outcome: 'INDETERMINATE', txHash: priorHash, assessments: { dissensus: {}, open: {}, resolve: {} } },
};

test('structured adjudication retry appends a new job while preserving the prior decision', async () => {
  const next = await changeAgreement(agreement, oracle, 'retry-adjudication', { previousDecisionTxHash: priorHash },
    { origin: 'https://example.test', now: '2026-11-25T10:00:00.000Z' });
  assert.equal(next.revision, 20);
  assert.equal(next.state, 'assessment_pending');
  assert.equal(next.decision, null);
  assert.deepEqual(next.decisionHistory, [agreement.decision]);
  assert.equal(next.queuedJob.id, `${agreement.id}.assessment.2`);
  assert.equal(next.queuedJob.intent.phase, 'counsel');
  assert.equal(next.queuedJob.intent.retryOf, priorHash);
});

test('retry rejects the wrong role, stale transaction and non-indeterminate state', async () => {
  await assert.rejects(changeAgreement(agreement, agreement.payer, 'retry-adjudication',
    { previousDecisionTxHash: priorHash }, { origin: 'https://example.test', now: '' }), RequestError);
  await assert.rejects(changeAgreement(agreement, oracle, 'retry-adjudication',
    { previousDecisionTxHash: `0x${'3'.repeat(64)}` }, { origin: 'https://example.test', now: '' }), RequestError);
  await assert.rejects(changeAgreement({ ...agreement, decision: { ...agreement.decision, outcome: 'FULFILLED' } }, oracle,
    'retry-adjudication', { previousDecisionTxHash: priorHash }, { origin: 'https://example.test', now: '' }), RequestError);
});
