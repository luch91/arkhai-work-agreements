import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captureTimeoutTrial } from '../fixtures/order-service/timeout-recovery.mjs';

test('a timeout before dispatch leaves no durable order and the retry creates one', async () => {
  const trial = await captureTimeoutTrial('before-dispatch');
  assert.equal(trial.events[0].clientStatus, 504);
  assert.equal(trial.events[0].forwarded, false);
  assert.equal(trial.persistedAtRestart, 0);
  assert.equal(trial.events[1].clientStatus, 201);
  assert.equal(trial.finalStoredRows, 1);
});

test('the same key and payload create duplicates when the order commits before the response is lost', async () => {
  const trial = await captureTimeoutTrial('after-order-write');
  const [first, retry] = trial.events;
  assert.equal(first.clientStatus, 504);
  assert.equal(first.replayIndexWritten, false);
  assert.equal(trial.persistedAtRestart, 1);
  assert.equal(trial.replayEntriesAtRestart, 0);
  assert.equal(first.requestKey, retry.requestKey);
  assert.equal(first.payloadDigest, retry.payloadDigest);
  assert.notEqual(first.committedOrderId, retry.returnedOrderId);
  assert.equal(trial.finalStoredRows, 2);
});

test('the same payload under a new key also produces two rows, so row count alone cannot establish a replay', async () => {
  const failed = await captureTimeoutTrial('after-order-write');
  const control = await captureTimeoutTrial('after-write-different-key');
  const [first, next] = control.events;
  assert.notEqual(first.requestKey, next.requestKey);
  assert.equal(first.payloadDigest, next.payloadDigest);
  assert.equal(control.finalStoredRows, 2);
  const observations = trial => trial.events.map(({ requestKey: _key, ...evidence }) => evidence);
  assert.deepEqual(observations(control), observations(failed));
});
