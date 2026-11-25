import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RequestError } from '../app/domain.mjs';
import { paymentIntent } from '../app/payment.mjs';

const payer = '0x0000000000000000000000000000000000000001';
const fulfiller = '0x0000000000000000000000000000000000000002';
const oracle = '0x0000000000000000000000000000000000000003';
const base = {
  id: 'separate-protected-fixture', payer, fulfiller, oracle,
  version: { terms: { expiry: '2026-01-01T00:00:00.000Z', payment: { amount: '1000000' },
    disputeProcedure: 'Frozen evidence review.' }, canonical: '{"fixture":true}' },
  escrow: { uid: `0x${'1'.repeat(64)}` }, fulfilment: { uid: `0x${'2'.repeat(64)}` },
};

test('a separate indeterminate case protects escrow from arbitration and collection', () => {
  const agreement = { ...base, state: 'manual_review', decision: { outcome: 'INDETERMINATE' } };
  assert.throws(() => paymentIntent(agreement, oracle, 'arbitrate'), RequestError);
  assert.throws(() => paymentIntent(agreement, fulfiller, 'collect'), RequestError);
  assert.equal(paymentIntent(agreement, payer, 'refund').step, 'refund');
});

test('a separate expired deficient case exposes reclaim only to its payer', () => {
  const agreement = { ...base, id: 'separate-expired-fixture', state: 'refund_ready',
    decision: { outcome: 'NOT_FULFILLED' } };
  const reclaim = paymentIntent(agreement, payer, 'refund');
  assert.equal(reclaim.from, payer);
  assert.equal(reclaim.step, 'refund');
  assert.throws(() => paymentIntent(agreement, fulfiller, 'refund'), RequestError);
  assert.throws(() => paymentIntent(agreement, oracle, 'arbitrate'), RequestError);
});
