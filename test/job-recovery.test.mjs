import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { disputeEvidenceBinding } from '../app/domain.mjs';
import { advanceJobs } from '../app/jobs.mjs';
import { paymentIntent } from '../app/payment.mjs';
import { append, getAgreement } from '../app/store.mjs';
import { sha256 } from '../src/evidence.mjs';

const payer = '0x0000000000000000000000000000000000000001';
const fulfiller = '0x0000000000000000000000000000000000000002';
const oracle = '0x0000000000000000000000000000000000000003';
const transactionHash = `0x${'9'.repeat(64)}`;
const migrations = ['0001_workflow.sql', '0002_authentication_audit.sql']
  .map(name => readFileSync(new URL(`../app/migrations/${name}`, import.meta.url), 'utf8'));

function database(context) {
  const sqlite = new DatabaseSync(':memory:');
  for (const migration of migrations) sqlite.exec(migration);
  context.after(() => sqlite.close());
  let failNextEventInsert = false;
  let failNextJobCompletion = false;
  const db = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return {
        bind(...args) {
          return {
            first: async () => statement.get(...args) ?? null,
            all: async () => ({ success: true, results: statement.all(...args) }),
            run: async () => {
              if (failNextEventInsert && /INSERT OR IGNORE INTO agreement_events/.test(sql)) {
                failNextEventInsert = false;
                throw new Error('simulated D1 write interruption');
              }
              if (failNextJobCompletion && /UPDATE jobs SET status = 'verified'/.test(sql)) {
                failNextJobCompletion = false;
                throw new Error('simulated D1 job-completion interruption');
              }
              return { meta: statement.run(...args) };
            },
          };
        },
        all: async () => ({ success: true, results: statement.all() }),
      };
    },
  };
  return { db, sqlite, failNextInsert() { failNextEventInsert = true; },
    failNextCompletion() { failNextJobCompletion = true; } };
}

async function seeded(context, { step = 'approve', state = 'accepted', actor = payer, prepare = () => {} } = {}) {
  const harness = database(context);
  for (const wallet of [payer, fulfiller, oracle]) {
    harness.sqlite.prepare('INSERT INTO agents VALUES (?, ?, ?)').run(`agent-${wallet.slice(-1)}`, wallet, new Date().toISOString());
  }
  const agreement = {
    id: `recovery-${step}`, payer, fulfiller, oracle, state, revision: 1, paymentReceipts: {},
    version: { hash: sha256('terms'), canonical: '{"terms":true}', terms: {
      expiry: '2099-01-01T00:00:00.000Z', disputeProcedure: 'Counsel review.',
    } },
    ...(step === 'collect' && { escrow: { uid: sha256('escrow') }, fulfilment: { uid: sha256('fulfilment') } }),
  };
  prepare(agreement);
  const intent = { ...paymentIntent(agreement, actor, step), gas: '0x10000',
    maxFeePerGas: '0x100', maxPriorityFeePerGas: '0x10' };
  agreement.queuedJob = { id: `${agreement.id}.${step}.1`, kind: `payment:${step}`, intent, txHash: transactionHash };
  await append(harness.db, agreement, actor, `reserved:${step}`, `reserve-${step}`, sha256(`reserve-${step}`), new Date().toISOString());
  return { ...harness, agreement, intent };
}

async function job(sqlite, id) {
  return sqlite.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
}

test('RPC failure and delayed finality retain the original hash for retry', async context => {
  const { db, sqlite, agreement } = await seeded(context);
  const dependencies = { paymentVerifier: async () => { throw new Error('simulated RPC timeout'); } };
  await advanceJobs({ DB: db }, agreement.id, dependencies);
  let saved = await job(sqlite, agreement.queuedJob.id);
  assert.equal(saved.status, 'retry');
  assert.equal(saved.tx_hash, transactionHash);
  assert.match(saved.last_error, /temporarily unavailable/);

  sqlite.prepare('UPDATE jobs SET next_at = 0').run();
  await advanceJobs({ DB: db }, agreement.id, { paymentVerifier: async () => null });
  saved = await job(sqlite, agreement.queuedJob.id);
  assert.equal(saved.status, 'retry');
  assert.equal(saved.tx_hash, transactionHash);
  assert.match(saved.last_error, /finality/);
  assert.equal((await getAgreement(db, agreement.id)).state, 'accepted');
});

test('concurrent duplicate polling leases one verifier execution', async context => {
  const { db, sqlite, agreement } = await seeded(context);
  let calls = 0;
  const dependencies = { paymentVerifier: async () => {
    calls += 1;
    await new Promise(resolve => setTimeout(resolve, 25));
    return null;
  } };
  await Promise.all([advanceJobs({ DB: db }, agreement.id, dependencies), advanceJobs({ DB: db }, agreement.id, dependencies)]);
  assert.equal(calls, 1);
  assert.equal((await job(sqlite, agreement.queuedJob.id)).attempts, 1);
});

test('a fresh invocation recovers an expired Worker lease using the persisted hash', async context => {
  const { db, sqlite, agreement } = await seeded(context);
  sqlite.prepare("UPDATE jobs SET status = 'running', lease = 'prior-worker', next_at = ?").run(Date.now() + 60_000);
  const unexpected = async () => assert.fail('An active lease must prevent a second verification.');
  await advanceJobs({ DB: db }, agreement.id, { paymentVerifier: unexpected });
  assert.equal((await job(sqlite, agreement.queuedJob.id)).lease, 'prior-worker');

  sqlite.prepare('UPDATE jobs SET next_at = 0').run();
  const verified = [];
  await advanceJobs({ DB: db }, agreement.id, { paymentVerifier: async (_env, _agreement, _intent, hash) => {
    verified.push(hash);
    return { hash, step: 'approve' };
  } });
  assert.deepEqual(verified, [transactionHash]);
  assert.equal((await job(sqlite, agreement.queuedJob.id)).status, 'verified');
  assert.equal((await getAgreement(db, agreement.id)).state, 'token_approved');
});

test('storage interruption after verified collection cannot create partial settlement', async context => {
  const { db, sqlite, agreement, failNextInsert, failNextCompletion } = await seeded(context,
    { step: 'collect', state: 'arbitrated', actor: fulfiller });
  const receipt = { hash: transactionHash, chainId: 11155111, step: 'collect', amount: '1000000',
    beneficiary: fulfiller, escrowUid: agreement.escrow.uid, fulfilmentUid: agreement.fulfilment.uid };
  failNextInsert();
  await advanceJobs({ DB: db }, agreement.id, { paymentVerifier: async () => receipt });
  let saved = await job(sqlite, agreement.queuedJob.id);
  assert.equal(saved.status, 'retry');
  assert.equal(saved.tx_hash, transactionHash);
  assert.equal((await getAgreement(db, agreement.id)).state, 'arbitrated');

  failNextCompletion();
  sqlite.prepare('UPDATE jobs SET next_at = 0').run();
  await advanceJobs({ DB: db }, agreement.id, { paymentVerifier: async () => receipt });
  assert.equal((await job(sqlite, agreement.queuedJob.id)).status, 'retry');
  assert.equal((await getAgreement(db, agreement.id)).settlement.hash, transactionHash);
  sqlite.prepare('UPDATE jobs SET next_at = 0').run();
  let repeatedVerification = false;
  await advanceJobs({ DB: db }, agreement.id, { paymentVerifier: async () => {
    repeatedVerification = true;
    return receipt;
  } });
  assert.equal(repeatedVerification, false);
  saved = await job(sqlite, agreement.queuedJob.id);
  const settled = await getAgreement(db, agreement.id);
  assert.equal(saved.status, 'verified');
  assert.equal(settled.state, 'settled');
  assert.equal(settled.settlement.hash, transactionHash);
  assert.equal(sqlite.prepare("SELECT count(*) AS count FROM agreement_events WHERE action = 'verified:payment:collect'").get().count, 1);
});

test('refund receipt projection survives a job write failure and concurrent retries', async context => {
  const step = 'refund-on-rejection';
  const claimUid = sha256('payer claim');
  const { db, sqlite, agreement, failNextCompletion } = await seeded(context, {
    step, state: 'refund_authorised', prepare(current) {
      current.version.terms.settlementMode = 'rejection-refund';
      current.escrow = { uid: sha256('escrow') };
      current.fulfilment = { uid: sha256('fulfilment') };
      current.dispute = { frozen: { hash: sha256('evidence') } };
      current.decision = { outcome: 'NOT_FULFILLED', chainId: 61997, txHash: sha256('decision'), inputHash: sha256('input'),
        evidenceHash: current.dispute.frozen.hash, binding: disputeEvidenceBinding(current) };
      current.refundClaim = { uid: claimUid, decisionHash: current.decision.txHash };
      current.paymentReceipts['authorise-refund'] = { hash: sha256('authorisation'), claimUid, decisionHash: current.decision.txHash };
    },
  });
  const receipt = { hash: transactionHash, step, chainId: 11155111, decisionHash: agreement.decision.txHash,
    escrowUid: agreement.escrow.uid, amount: '1000000', beneficiary: payer };
  failNextCompletion();
  await advanceJobs({ DB: db }, agreement.id, { paymentVerifier: async () => receipt });
  assert.equal((await job(sqlite, agreement.queuedJob.id)).status, 'retry');
  assert.equal((await getAgreement(db, agreement.id)).state, 'refunded');
  sqlite.prepare('UPDATE jobs SET next_at = 0').run();
  const dependencies = { paymentVerifier: async () => assert.fail('The saved refund must prevent a second verification.') };
  await Promise.all([advanceJobs({ DB: db }, agreement.id, dependencies), advanceJobs({ DB: db }, agreement.id, dependencies)]);
  assert.equal((await job(sqlite, agreement.queuedJob.id)).status, 'verified');
  assert.deepEqual((await getAgreement(db, agreement.id)).settlement, receipt);
  assert.equal(sqlite.prepare('SELECT count(*) AS count FROM agreement_events WHERE action = ?').get(`verified:payment:${step}`).count, 1);
});
