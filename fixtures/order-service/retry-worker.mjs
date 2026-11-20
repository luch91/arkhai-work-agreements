import { parentPort, workerData } from 'node:worker_threads';
import { handleOrderRequest } from './api.mjs';
import { OrderStore } from './orders.mjs';

const { path, key, payload, requests, gate } = workerData;
const store = new OrderStore(path);
const start = new Int32Array(gate);

try {
  parentPort.postMessage('ready');
  if (Atomics.wait(start, 0, 0, 5_000) === 'timed-out') {
    throw new Error('Concurrent request barrier timed out.');
  }
  const responses = await Promise.all(Array.from({ length: requests }, async () => {
    const response = await handleOrderRequest(new Request('http://fixture.invalid/orders', {
      method: 'POST',
      headers: { 'idempotency-key': key, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    }), store);
    return { status: response.status, body: await response.json() };
  }));
  parentPort.postMessage(responses);
} finally {
  store.close();
}
