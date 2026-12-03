import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { decodeFunctionData } from 'viem';
import worker from '../app/worker.mjs';
import { advanceAssessment } from '../app/assessment.mjs';
import { append, getAgreement } from '../app/store.mjs';
import { contracts, encodeAgreementDemand, paymentIntent } from '../app/payment.mjs';
import { changeAgreement, disputeEvidenceBinding, RequestError } from '../app/domain.mjs';
import { sha256, verifyDisputeEvidence } from '../src/evidence.mjs';

const origin = 'https://agreements.example';
const signer = () => privateKeyToAccount(generatePrivateKey());
const migrations = ['0001_workflow.sql', '0002_authentication_audit.sql']
  .map(name => readFileSync(new URL(`../app/migrations/${name}`, import.meta.url), 'utf8'));

test('the funding intent matches the pinned Alkahest escrow ABI and amount', () => {
  const artifact = new URL('../src/abi/alkahest-escrow.json', import.meta.url);
  const { abi } = JSON.parse(readFileSync(artifact, 'utf8'));
  const payer = signer().address.toLowerCase();
  const expiry = '2099-07-01T00:00:00.000Z';
  const agreement = { payer, oracle: signer().address, state: 'token_approved',
    version: { canonical: 'Accepted terms', terms: { expiry, disputeProcedure: 'Refer to Counsel.' } } };
  const intent = paymentIntent(agreement, payer, 'fund');
  const decoded = decodeFunctionData({ abi, data: intent.data });
  assert.equal(decoded.functionName, 'doObligation');
  const [obligation, expiration] = decoded.args;
  assert.equal(obligation.arbiter, contracts.oracle);
  assert.equal(obligation.demand, encodeAgreementDemand(agreement).outer);
  assert.equal(obligation.amount, 1000000n);
  assert.equal(expiration, BigInt(Date.parse(expiry) / 1000));
});

function harness(testContext) {
  const sqlite = new DatabaseSync(':memory:');
  for (const migration of migrations) sqlite.exec(migration);
  testContext.after(() => sqlite.close());
  const db = {
    prepare(sql) {
      const prepared = sqlite.prepare(sql);
      return {
        bind(...args) {
          return {
            first: async () => prepared.get(...args) ?? null,
            all: async () => ({ success: true, results: prepared.all(...args) }),
            run: async () => ({ meta: prepared.run(...args) }),
          };
        },
        all: async () => ({ success: true, results: prepared.all() }),
      };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const values = await Promise.all(statements.map(statement => statement.run()));
        sqlite.exec('COMMIT');
        return values;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const storage = new Map();
  const env = { DB: db, SEPOLIA_ORACLE_WALLET: signer().address,
    EVIDENCE: {
      async put(key, bytes) { storage.set(key, bytes.slice()); },
      async get(key) {
        const bytes = storage.get(key);
        return bytes ? { arrayBuffer: async () => bytes.buffer } : null;
      },
    },
  };
  const ctx = { waitUntil(promise) { background.push(promise); } };
  const background = [];
  async function call(path, { token, data, key = crypto.randomUUID() } = {}) {
    return worker.fetch(new Request(`${origin}/api/${path}`, {
      method: data === undefined ? 'GET' : 'POST',
      headers: { ...(token && { authorization: `Bearer ${token}` }),
        ...(data !== undefined && { 'content-type': 'application/json', 'idempotency-key': key }) },
      body: data === undefined ? undefined : JSON.stringify(data),
    }), env, ctx);
  }
  async function authenticate(account) {
    const challenge = await (await call('auth/challenge', { data: { wallet: account.address } })).json();
    const data = { id: challenge.id, signature: await account.signMessage({ message: challenge.message }) };
    const response = await call('auth/verify', { data });
    assert.equal(response.status, 200);
    assert.equal((await call('auth/verify', { data })).status, 401);
    return (await response.json()).token;
  }
  return { env, sqlite, call, authenticate, background };
}

function agreementTerms(fulfiller) {
  return {
    fulfiller, task: 'Persist one order for same-key concurrent retries.', deliverables: ['Order handler patch'],
    criteria: ['Concurrent retries persist one order'], evidenceRequirements: 'A pinned deterministic test report.',
    disputeProcedure: 'Counsel checks admissible evidence after both advisory assessments.',
    deadline: '2099-06-01T00:00:00.000Z', expiry: '2099-06-02T00:00:00.000Z',
  };
}

test('oracle workspace retains manual review and completed settlement records without exposing drafts', async t => {
  const h=harness(t), payer=signer(), fulfiller=signer(), oracle=signer(), stranger=signer();
  h.env.SEPOLIA_ORACLE_WALLET=oracle.address;
  h.env.REJECTION_REFUND_ENABLED='true';
  const payerToken=await h.authenticate(payer), oracleToken=await h.authenticate(oracle), strangerToken=await h.authenticate(stranger);
  const created=await (await h.call('agreements',{token:payerToken,data:{...agreementTerms(fulfiller.address),settlementMode:'rejection-refund'}})).json();
  assert.deepEqual(await (await h.call('agreements',{token:oracleToken})).json(),[]);
  for(const state of ['assessment_pending','manual_review','release_ready','arbitrated','settled','refund_ready','refund_claimed','refund_authorised','refunded']){
    const previous=await getAgreement(h.env.DB,created.id);
    await append(h.env.DB,{...previous,state,revision:previous.revision+1},'system:fixture','fixture:'+state,crypto.randomUUID(),'fixture',new Date().toISOString());
    const list=await (await h.call('agreements',{token:oracleToken})).json();
    assert.equal(list[0]?.id,created.id,state);
    assert.equal((await h.call('agreements/'+created.id,{token:oracleToken})).status,200);
    assert.deepEqual(await (await h.call('agreements',{token:strangerToken})).json(),[]);
  }
});

test('two wallets accept the same immutable version and duplicate creates return the original agreement', async t => {
  const { call, authenticate } = harness(t);
  const payer = signer();
  const fulfiller = signer();
  const outsider = signer();
  const payerToken = await authenticate(payer);
  const fulfillerToken = await authenticate(fulfiller);
  const outsiderToken = await authenticate(outsider);
  const terms = agreementTerms(fulfiller.address);
  const key = 'create-agreement-idempotency';
  const [a, b] = await Promise.all([
    call('agreements', { token: payerToken, key, data: terms }),
    call('agreements', { token: payerToken, key, data: terms }),
  ]);
  assert.ok([200, 201].includes(a.status) && [200, 201].includes(b.status));
  assert.match(a.headers.get('x-request-id'), /.+/);
  const agreement = await a.json();
  assert.equal((await b.json()).id, agreement.id);
  assert.equal((await call('agreements', { token: payerToken, key, data: { ...terms, task: 'Other task' } })).status, 409);
  const path = `agreements/${agreement.id}`;
  assert.equal((await call(path, { token: fulfillerToken })).status, 404);
  const proposal = await (await call(`${path}/messages`, { token: payerToken })).json();
  assert.equal((await call(`${path}/propose`, {
    token: payerToken, data: { signature: await outsider.signMessage({ message: proposal.propose }) },
  })).status, 403);
  assert.equal((await call(`${path}/propose`, {
    token: payerToken, data: { signature: await payer.signMessage({ message: proposal.propose }) },
  })).status, 200);
  assert.equal((await call(path, { token: outsiderToken })).status, 404);
  const old = await (await call(`${path}/messages`, { token: fulfillerToken })).json();
  const oldSignature = await fulfiller.signMessage({ message: old.accept });
  await call(`${path}/revise`, { token: payerToken, data: { ...terms, criteria: ['Exactly one persisted record under concurrent retries'] } });
  const revised = await (await call(`${path}/messages`, { token: payerToken })).json();
  await call(`${path}/propose`, { token: payerToken, data: { signature: await payer.signMessage({ message: revised.propose }) } });
  assert.equal((await call(`${path}/accept`, { token: fulfillerToken, data: { signature: oldSignature } })).status, 403);
  const acceptedMessage = (await (await call(`${path}/messages`, { token: fulfillerToken })).json()).accept;
  const accepted = await call(`${path}/accept`, {
    token: fulfillerToken, data: { signature: await fulfiller.signMessage({ message: acceptedMessage }) },
  });
  assert.equal(accepted.status, 200);
  const audit = await (await call(path, { token: payerToken })).json();
  assert.equal(audit.agreement.state, 'accepted');
  assert.equal(audit.agreement.version.number, 2);
  assert.deepEqual(audit.events.map(event => event.action), ['created', 'propose', 'revise', 'propose', 'accept']);
  assert.ok(audit.events.every(event => event.request_key && /^0x[0-9a-f]{64}$/.test(event.request_hash)));
  assert.throws(() => paymentIntent(audit.agreement, fulfiller.address.toLowerCase(), 'approve'), RequestError);
  assert.equal(paymentIntent(audit.agreement, payer.address.toLowerCase(), 'approve').chainId, 11155111);
});

test('private evidence is participant-only and forces manual review without a payment action', async t => {
  const { call, authenticate, env, sqlite, background } = harness(t);
  const payer = signer();
  const fulfiller = signer();
  const outsider = signer();
  const payerToken = await authenticate(payer);
  const fulfillerToken = await authenticate(fulfiller);
  const outsiderToken = await authenticate(outsider);
  const created = await (await call('agreements', { token: payerToken, data: agreementTerms(fulfiller.address) })).json();
  const seeded = { ...created, revision: 2, state: 'under_review', escrow: { uid: sha256('fixture escrow') },
    fulfilment: { hash: sha256('fixture fulfilment'), uid: sha256('fixture fulfilment uid') } };
  await append(env.DB, seeded, 'test:fixture', 'test:seed', 'local-fixture', sha256('fixture'), new Date().toISOString());
  const path = `agreements/${created.id}`;
  const evidenceInput = { type: 'test-report', content: 'dGVzdA==', filename: 'report.txt' };
  const evidenceKey = 'fixture-private-upload';
  const bucket = env.EVIDENCE;
  env.EVIDENCE = { ...bucket, put: async () => { throw new Error('fixture R2 outage'); } };
  const failed = await call(`${path}/evidence`, { token: fulfillerToken, key: evidenceKey, data: evidenceInput });
  assert.equal(failed.status, 500);
  assert.equal((await getAgreement(env.DB, created.id)).revision, seeded.revision);
  env.EVIDENCE = bucket;
  const evidenceResult = await call(`${path}/evidence`, { token: fulfillerToken, key: evidenceKey, data: evidenceInput });
  assert.equal(evidenceResult.status, 200);
  const item = (await evidenceResult.json()).evidence[0];
  const filePath = `${path}/file/${item.id}`;
  assert.equal((await call(filePath, { token: outsiderToken })).status, 404);
  assert.equal(await (await call(filePath, { token: payerToken })).text(), 'test');
  const openRequest = { token: payerToken, key: 'fixture-dispute', data: { objection: 'Concurrent test missing.' } };
  const opened = await call(`${path}/dispute`, openRequest);
  assert.equal(opened.status, 200);
  const openedState = await opened.json();
  const { opening } = openedState.dispute;
  const openedSnapshot = JSON.parse(opening.canonical);
  assert.equal(opening.hash, sha256(opening.canonical));
  assert.equal(openedSnapshot.evidenceHash, sha256(JSON.stringify(openedState.evidence)));
  assert.equal(openedSnapshot.escrowUid, seeded.escrow.uid);
  assert.equal(openedSnapshot.openedAt, openedState.dispute.openedAt);
  assert.equal(Object.hasOwn(openedSnapshot, 'response'), false);
  assert.deepEqual(await (await call(`${path}/dispute`, openRequest)).json(), openedState);
  assert.equal((await call(`${path}/evidence`, { token: fulfillerToken, data: evidenceInput })).status, 409);

  const responseInput = { response: 'See the private report.' };
  const responseContext = { origin, now: new Date().toISOString() };
  await assert.rejects(changeAgreement({ ...openedState, evidence: [] }, openedState.fulfiller,
    'respond', responseInput, responseContext), /no longer matches the dispute opening/);
  const { opening: unused, ...legacyDispute } = openedState.dispute;
  const legacyResponse = await changeAgreement({ ...openedState, dispute: legacyDispute }, openedState.fulfiller,
    'respond', responseInput, responseContext);
  assert.equal(JSON.parse(legacyResponse.dispute.frozen.canonical).schemaVersion, 1);

  const response = await call(`${path}/respond`, { token: fulfillerToken, data: responseInput });
  assert.equal(response.status, 202);
  const pending = await response.json();
  assert.deepEqual(pending.dispute.opening, opening);
  const { canonical, hash } = pending.dispute.frozen;
  const frozen = verifyDisputeEvidence(canonical, hash, disputeEvidenceBinding(pending));
  assert.equal(frozen.schemaVersion, 2);
  assert.equal(frozen.openingHash, opening.hash);
  assert.equal(frozen.response, responseInput.response);
  assert.equal(pending.queuedJob.intent.hash, hash);
  await assert.rejects(advanceAssessment({}, { ...pending, evidence: [] },
    { intent: JSON.stringify(pending.queuedJob.intent) },
    () => assert.fail('Changed evidence must fail before reserving an assessment.')),
  /no longer matches the dispute opening/);
  await assert.rejects(advanceAssessment({}, { ...pending, dispute: { ...pending.dispute, response: 'Changed response' } },
    { intent: JSON.stringify(pending.queuedJob.intent) },
    () => assert.fail('Changed statements must fail before reserving an assessment.')),
  /statements do not match/);
  await Promise.all(background);
  const state = await getAgreement(env.DB, created.id);
  assert.equal(state.state, 'manual_review');
  assert.equal(state.decision.outcome, 'INDETERMINATE');
  assert.equal(state.escrow.uid, seeded.escrow.uid);
  assert.throws(() => paymentIntent(state, created.oracle, 'arbitrate'), RequestError);
  assert.throws(() => sqlite.exec('DELETE FROM agreement_events'), /immutable/i);
});
