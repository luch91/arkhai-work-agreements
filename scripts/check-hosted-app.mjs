import assert from 'node:assert/strict';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const url = new URL(process.argv[2] || 'http://127.0.0.1:8789');
const readOnly = process.argv.includes('--read-only');

async function call(path, { token, data, key = crypto.randomUUID(), status = 200 } = {}) {
  const response = await fetch(new URL(`/api/${path}`, url), {
    method: data === undefined ? 'GET' : 'POST',
    headers: { ...(token && { authorization: `Bearer ${token}` }),
      ...(data !== undefined && { 'content-type': 'application/json', 'idempotency-key': key }) },
    ...(data !== undefined && { body: JSON.stringify(data) }),
    signal: AbortSignal.timeout(20_000),
  });
  const payload = await response.json();
  assert.equal(response.status, status, JSON.stringify(payload));
  return payload;
}

async function signIn() {
  const account = privateKeyToAccount(generatePrivateKey());
  const challenge = await call('auth/challenge', { data: { wallet: account.address } });
  const verify = { id: challenge.id, signature: await account.signMessage({ message: challenge.message }) };
  const session = await call('auth/verify', { data: verify });
  await call('auth/verify', { data: verify, status: 401 });
  return { account, token: session.token };
}

const health = await call('health');
assert.deepEqual(health, { ready: true, paymentChainId: 11155111, decisionChainId: 61997 });
const html = await (await fetch(url, { signal: AbortSignal.timeout(20_000) })).text();
assert.ok(html.includes('<title>Thesmia</title>'));
if (readOnly) {
  await call('agreements', { status: 401 });
  console.log(JSON.stringify({ url: url.origin, health, title: 'Thesmia',
    checks: ['frontend asset', 'API proxy', 'unauthenticated access denied'], mode: 'read-only' }, null, 2));
  process.exit(0);
}
const payer = await signIn();
const fulfiller = await signIn();
const outsider = await signIn();
const terms = {
  fulfiller: fulfiller.account.address,
  task: 'Deployment check for the work agreement API',
  deliverables: ['Record an authenticated versioned proposal for verification'],
  criteria: ['The payer and fulfiller sign the same terms hash'],
  evidenceRequirements: 'Retain the append-only proposal and acceptance events.',
  disputeProcedure: 'Send disputed work to Counsel for adjudication.',
  deadline: '2099-06-01T00:00:00.000Z',
  expiry: '2099-06-02T00:00:00.000Z',
};
const key = crypto.randomUUID();
const agreement = await call('agreements', { token: payer.token, data: terms, key, status: 201 });
const replay = await call('agreements', { token: payer.token, data: terms, key });
assert.equal(agreement.id, replay.id);
const path = `agreements/${agreement.id}`;
const proposed = await call(`${path}/messages`, { token: payer.token });
await call(`${path}/propose`, { token: payer.token, data: { signature: await payer.account.signMessage({ message: proposed.propose }) } });
await call(path, { token: outsider.token, status: 404 });
const invite = await call(`${path}/messages`, { token: fulfiller.token });
await call(`${path}/accept`, { token: fulfiller.token, status: 403,
  data: { signature: await outsider.account.signMessage({ message: invite.accept }) } });
await call(`${path}/accept`, { token: fulfiller.token,
  data: { signature: await fulfiller.account.signMessage({ message: invite.accept }) } });
const persisted = await call(path, { token: payer.token });
assert.equal(persisted.agreement.state, 'accepted');
assert.equal(persisted.agreement.version.hash, agreement.version.hash);
assert.deepEqual(persisted.events.map(event => event.action), ['created', 'propose', 'accept']);
console.log(JSON.stringify({ url: url.origin, health, agreementId: agreement.id, termsHash: agreement.version.hash,
  state: 'accepted', auditEvents: persisted.events.map(event => event.action),
  checks: ['wallet challenge replay', 'agreement request replay', 'outsider access', 'incorrect signer'] }, null, 2));
