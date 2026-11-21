import { parentPort, workerData } from 'node:worker_threads';
import { handleOrderRequest } from './api.mjs';
import { DeficientOrderStore } from './deficient-orders.mjs';

const barrier = new Int32Array(workerData.barrier);
const store = new DeficientOrderStore(workerData.path, () => {
  if (Atomics.add(barrier, 0, 1) === 1) Atomics.notify(barrier, 0);
  else if (Atomics.wait(barrier, 0, 1, 10_000) === 'timed-out') {
    throw new Error('Second worker did not reach the insert barrier.');
  }
});

try {
  const response = await handleOrderRequest(new Request('http://fixture.invalid/orders', {
    method: 'POST', headers: { 'idempotency-key': 'overlap' },
    body: JSON.stringify({ product: 'notebook', quantity: 2 }),
  }), store);
  parentPort.postMessage({ status: response.status, orderId: (await response.json()).id });
} finally {
  store.close();
}
