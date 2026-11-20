import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { handleOrderRequest } from '../fixtures/order-service/api.mjs';
import { OrderStore } from '../fixtures/order-service/orders.mjs';

const order = { product: 'notebook', quantity: 2 };

async function submit(store, key, payload = order) {
  const response = await handleOrderRequest(new Request('http://fixture.invalid/orders', {
    method: 'POST',
    headers: { 'idempotency-key': key, 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  }), store);
  return { status: response.status, body: await response.json() };
}

function setup(context) {
  const store = new OrderStore();
  context.after(() => store.close());
  return store;
}

test('sequential retries return the persisted order', async context => {
  const store = setup(context);
  const first = await submit(store, 'sequential');
  const retry = await submit(store, 'sequential');
  assert.equal(first.status, 201);
  assert.equal(retry.status, 200);
  assert.deepEqual(retry.body, first.body);
  assert.equal(store.count(), 1);
});

test('overlapping requests with one key create exactly one order', { timeout: 10_000 }, async context => {
  const directory = mkdtempSync(join(tmpdir(), 'order-fixture-'));
  const path = join(directory, 'orders.sqlite');
  const store = new OrderStore(path);
  const workers = [];
  context.after(async () => {
    await Promise.all(workers.map(worker => worker.terminate()));
    store.close();
    rmSync(directory, { recursive: true });
  });

  const start = new Int32Array(new SharedArrayBuffer(4));
  let ready = 0;
  const batches = Array.from({ length: 2 }, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../fixtures/order-service/retry-worker.mjs', import.meta.url), {
      workerData: { path, key: 'concurrent', payload: order, requests: 8, gate: start.buffer },
    });
    workers.push(worker);
    worker.on('error', reject);
    worker.on('exit', code => reject(new Error(`Concurrent order worker exited with code ${code}.`)));
    worker.on('message', message => {
      if (message !== 'ready') {
        resolve(message);
        return;
      }
      ready++;
      if (ready === 2) {
        Atomics.store(start, 0, 1);
        Atomics.notify(start, 0);
      }
    });
  }));
  const responses = (await Promise.all(batches)).flat();
  assert.equal(responses.filter(response => response.status === 201).length, 1);
  assert.equal(responses.filter(response => response.status === 200).length, 15);
  assert.equal(new Set(responses.map(response => response.body.id)).size, 1);
  assert.equal(store.count(), 1);
});

test('distinct keys with distinct orders create separate records', async context => {
  const store = setup(context);
  const first = await submit(store, 'paper');
  const second = await submit(store, 'binding', { product: 'folder', quantity: 1 });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.notEqual(first.body.id, second.body.id);
  assert.deepEqual(second.body, { id: second.body.id, product: 'folder', quantity: 1 });
  assert.equal(store.count(), 2);
});

test('a rejected request can be corrected and retried with the same key', async context => {
  const store = setup(context);
  const rejected = await submit(store, 'recover', { ...order, quantity: 0 });
  assert.equal(rejected.status, 400);
  assert.equal(store.count(), 0);
  const recovered = await submit(store, 'recover');
  const retry = await submit(store, 'recover');
  assert.equal(recovered.status, 201);
  assert.deepEqual(retry, { status: 200, body: recovered.body });
  assert.equal(store.count(), 1);
});

test('reusing a key for another payload preserves the original order', async context => {
  const store = setup(context);
  const first = await submit(store, 'same');
  const conflict = await submit(store, 'same', { ...order, quantity: 3 });
  assert.equal(conflict.status, 409);
  const retry = await submit(store, 'same');
  assert.deepEqual(retry, { status: 200, body: first.body });
  assert.equal(store.count(), 1);
});
