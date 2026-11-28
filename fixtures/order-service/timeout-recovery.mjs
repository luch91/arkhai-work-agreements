import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { handleOrderRequest } from './api.mjs';
import { OrderStore } from './orders.mjs';
import { sha256 } from '../../src/evidence.mjs';

// Synthetic gateway with a persistent replay index that is written after the order API responds.
// Losing the response before this index is updated exposes the submitted implementation's gap.
export async function captureTimeoutTrial(boundary) {
  if (!['before-dispatch', 'after-order-write', 'after-write-different-key'].includes(boundary)) {
    throw new TypeError('Unknown fault boundary.');
  }
  const directory = await mkdtemp(join(tmpdir(), 'thesmia-timeout-'));
  const ordersPath = join(directory, 'orders.sqlite');
  const replayPath = join(directory, 'replay.sqlite');
  let store;
  let replay;
  try {
    function open() {
      store = new OrderStore(ordersPath);
      replay = new DatabaseSync(replayPath);
      replay.exec('CREATE TABLE IF NOT EXISTS responses (request_key TEXT PRIMARY KEY, order_id INTEGER NOT NULL, payload_digest TEXT NOT NULL)');
    }
    function close() {
      store?.close();
      store = undefined;
      replay?.close();
      replay = undefined;
    }
    open();
    const payload = JSON.stringify({ product: 'notebook', quantity: 2 });
    const payloadDigest = sha256(payload);
    const events = [];
    async function attempt(requestKey, fault) {
      const prior = replay.prepare('SELECT order_id, payload_digest FROM responses WHERE request_key = ?').get(requestKey);
      const record = { requestKey, payloadDigest, replayIndexHit: Boolean(prior) };
      if (prior) {
        if (prior.payload_digest !== payloadDigest) throw new Error('Replay key and payload mismatch.');
        events.push({ ...record, clientStatus: 200, returnedOrderId: prior.order_id });
        return;
      }
      if (fault === 'before-dispatch') {
        events.push({ ...record, forwarded: false, clientStatus: 504, storedRows: store.count() });
        return;
      }
      const response = await handleOrderRequest(new Request('http://fixture.invalid/orders', {
        method: 'POST', headers: { 'idempotency-key': 'gateway-attempt-' + (events.length + 1) }, body: payload,
      }), store);
      if (response.status !== 201) throw new Error('Fixture expected a durable new order.');
      const order = await response.json();
      const written = { ...record, forwarded: true, committedOrderId: order.id, storedRows: store.count() };
      if (fault === 'after-order-write') {
        events.push({ ...written, clientStatus: 504, replayIndexWritten: false });
        return;
      }
      replay.prepare('INSERT INTO responses VALUES (?, ?, ?)').run(requestKey, order.id, payloadDigest);
      events.push({ ...written, clientStatus: 201, returnedOrderId: order.id, replayIndexWritten: true });
    }
    await attempt('client-order-1', boundary === 'before-dispatch' ? boundary : 'after-order-write');
    close();
    open();
    const persistedAtRestart = store.count();
    const replayEntriesAtRestart = replay.prepare('SELECT COUNT(*) AS total FROM responses').get().total;
    await attempt(boundary === 'after-write-different-key' ? 'client-order-2' : 'client-order-1');
    return { boundary, persistedAtRestart, replayEntriesAtRestart, events, finalStoredRows: store.count() };
  } finally {
    store?.close();
    replay?.close();
    await rm(directory, { recursive: true, force: true });
  }
}
