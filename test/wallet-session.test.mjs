import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../app/public/session.mjs';

const owner = '0x1111111111111111111111111111111111111111';
function fixture({ reject, changed = false, trackingFails = false } = {}) {
  const saved = new Map(), calls = [], listeners = new Map();
  const storage = { getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: k => saved.delete(k) };
  let signed = false;
  const provider = {
    on: (k, v) => listeners.set(k, v), removeListener: k => listeners.delete(k),
    async request(r) {
      calls.push(r.method);
      if (r.method === reject) throw Object.assign(new Error('Rejected'), { code: 4001 });
      if (r.method === 'eth_chainId') return '0xaa36a7';
      if (r.method === 'eth_requestAccounts' || r.method === 'eth_accounts') return [changed && signed ? '0x2222222222222222222222222222222222222222' : owner];
      if (r.method === 'personal_sign') { signed = true; return '0xsignature'; }
      if (r.method === 'eth_sendTransaction') return '0x' + 'a'.repeat(64);
    },
  };
  const fetcher = async (url, opts) => {
    calls.push(url);
    if (url.endsWith('challenge')) return Response.json({ id: 'once', message: 'Exact Worker challenge' });
    if (url.endsWith('verify')) return Response.json({ id: 'agent', wallet: owner, token: 'session-token' });
    assert.equal(opts.headers.authorization, 'Bearer session-token');
    if (url.endsWith('/me')) return Response.json({ id: 'agent', wallet: owner });
    if (url.includes('/payment/')) return Response.json({ queuedJob: { id: 'reserved', intent: { from: owner, to: owner, data: '0x', value: '0x0' } } });
    if (url.includes('/track/')) return trackingFails ? Response.json({ error: 'Unavailable' }, { status: 503 }) : Response.json({});
    throw new Error('Unexpected request ' + url);
  };
  return { session: createSession({ storage, fetcher }), provider, saved, calls, listeners };
}
test('wallet signs the Worker challenge before authenticating and clears on account change', async () => {
  const f = fixture();
  await f.session.connect(f.provider);
  assert.equal(f.session.identity.wallet, owner);
  assert(f.calls.indexOf('personal_sign') < f.calls.indexOf('/api/auth/verify'));
  f.listeners.get('accountsChanged')([]);
  assert.equal(f.session.identity, null);
  assert.equal(f.saved.has('arkhai.session'), false);
});
test('reload restores the saved session without a signature or account permission prompt', async () => {
  const f = fixture();
  await f.session.connect(f.provider);
  const before = f.calls.length;
  const restored = createSession({
    storage: { getItem: k => f.saved.get(k), setItem: (k,v) => f.saved.set(k,v), removeItem: k => f.saved.delete(k) },
    fetcher: async (url, opts) => {
      assert.equal(url, '/api/me');
      assert.equal(opts.headers.authorization, 'Bearer session-token');
      return Response.json({ id: 'agent', wallet: owner });
    },
  });
  assert.equal((await restored.restore(f.provider)).wallet, owner);
  assert.deepEqual(f.calls.slice(before), ['eth_accounts', 'eth_chainId']);
  restored.disconnect();
  assert.equal(f.saved.has('arkhai.session'), false);
});
test('rejected signature and changed signing account never authenticate', async () => {
  for (const options of [{ reject: 'personal_sign' }, { changed: true }]) {
    const f = fixture(options);
    await assert.rejects(f.session.connect(f.provider));
    assert.equal(f.session.identity, null);
    assert.equal(f.calls.includes('/api/auth/verify'), false);
  }
});
test('cancelling connection discards an eventual sign-in response', async () => {
  const f = fixture();
  const promise = f.session.connect(f.provider);
  f.session.cancelConnect();
  await assert.rejects(promise, /cancelled/);
  assert.equal(f.session.identity, null);
});
test('a failed tracking request preserves the real wallet transaction hash for recovery', async () => {
  const f = fixture({ trackingFails: true });
  await f.session.connect(f.provider);
  await assert.rejects(f.session.payment('agreement', 'fund'), /Unavailable/);
  assert.equal(f.saved.get('arkhai.tx.reserved'), '0x' + 'a'.repeat(64));
  assert(f.calls.indexOf('/api/agreements/agreement/payment/fund') < f.calls.indexOf('eth_sendTransaction'));
});
