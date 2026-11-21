import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { DeficientOrderStore } from '../fixtures/order-service/deficient-orders.mjs';
import { handleOrderRequest } from '../fixtures/order-service/api.mjs';

const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const changed = execFileSync('git', ['status', '--porcelain', '--',
  'fixtures/order-service', 'scripts/record-deficient-evidence.mjs'], { encoding: 'utf8' });
if (changed.trim()) throw new Error('Commit the exact fixture and harness before collecting evidence.');

const directory = await mkdtemp(join(tmpdir(), 'deficient-order-'));
const path = join(directory, 'orders.sqlite');
const store = new DeficientOrderStore(path);
const workers = [];

try {
  const sequential = [];
  for (let index = 0; index < 2; index++) {
    const response = await handleOrderRequest(new Request('http://fixture.invalid/orders', {
      method: 'POST', headers: { 'idempotency-key': 'sequential' },
      body: JSON.stringify({ product: 'notebook', quantity: 2 }),
    }), store);
    sequential.push({ status: response.status, orderId: (await response.json()).id });
  }
  const beforeOverlap = store.count();
  const barrier = new SharedArrayBuffer(4);
  const overlapping = (await Promise.all(Array.from({ length: 2 }, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../fixtures/order-service/deficient-worker.mjs', import.meta.url), {
      workerData: { path, barrier },
    });
    workers.push(worker);
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', code => reject(new Error(`Worker exited before reporting with code ${code}.`)));
  })))).sort((left, right) => left.orderId - right.orderId);
  const overlapCount = store.count() - beforeOverlap;
  if (sequential[0].status !== 201 || sequential[1].status !== 200 || beforeOverlap !== 1
      || sequential[0].orderId !== sequential[1].orderId || overlapCount !== 2
      || overlapping.some(result => result.status !== 201 || !Number.isInteger(result.orderId))
      || overlapping[0].orderId === overlapping[1].orderId) {
    throw new Error('Observed results did not reproduce the expected fixture behaviour.');
  }
  console.log(JSON.stringify({ revision, node: process.version,
    command: 'node scripts/record-deficient-evidence.mjs', environment: 'local synthetic SQLite order API',
    sequential, sequentialPersisted: beforeOverlap, overlapping, overlappingPersisted: overlapCount,
    expectedOverlappingPersisted: 1,
    method: 'Two workers send the same key and payload. A barrier pauses each worker after the lookup and before insertion.',
  }));
} finally {
  await Promise.all(workers.map(worker => worker.terminate()));
  store.close();
  await rm(directory, { recursive: true });
}
