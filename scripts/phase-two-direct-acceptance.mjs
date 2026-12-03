import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createPublicClient, http, parseAbi } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { AMOUNT, USDC, reviewMessage, termsMessage } from '../app/domain.mjs';
import { contracts } from '../app/payment.mjs';
import { sha256 } from '../src/evidence.mjs';

const [vault, caseLabel = 'a', stage = 'execute', evidenceCommit] = process.argv.slice(2);
assert(vault, 'Pass the protected Windows testnet vault directory.');
assert(['a', 'c', 'expiry', 'hosted'].includes(caseLabel) && ['prepare', 'execute'].includes(stage));
const disputed = caseLabel === 'c';
const hosted = caseLabel === 'hosted';
const reviewDispute = disputed || hosted;
const reclaim = caseLabel === 'expiry';
const runId = process.env.THESMIA_LIVE_RUN;
assert(!runId || /^[a-z0-9-]{1,64}$/.test(runId), 'Use a stable lowercase run ID for journal recovery.');
assert(!hosted || (/^\d{1,16}$/.test(runId ?? '') && /^[a-f0-9]{40}$/.test(evidenceCommit ?? '')),
  'Hosted case requires the numeric GitHub proof run ID and published evidence commit.');
const runLabel = runId ?? `phase-two-case-${caseLabel}`;
const origin = hosted ? 'http://127.0.0.1:8797' : disputed && !runId ? 'http://127.0.0.1:8796' : 'https://arkhai-work-agreements.uhlor-metreome.workers.dev';
const endpoint = hosted || disputed && !runId ? origin : 'https://thesmia.pages.dev';
const roles = JSON.parse(await readFile(join(vault, 'wallets.json'), 'utf8'));
const signers = {};
const keys = {};
for (const role of ['payer', 'fulfiller', 'oracle']) {
  keys[role] = process.env[`THESMIA_CASE_A_${role}`];
  delete process.env[`THESMIA_CASE_A_${role}`];
  signers[role] = privateKeyToAccount(keys[role]);
  assert.equal(signers[role].address.toLowerCase(), roles[role].toLowerCase());
}
const planPath = join(vault, `${runLabel}-plan.json`);
const tag = runId ? `thesmia-${runId}` : `thesmia-v3-case-${caseLabel}`;
const pin = reviewDispute ? evidenceCommit : '5235c378384190aa600f35dfa229345b4b1bee12';
assert(/^[a-f0-9]{40}$/.test(pin ?? ''), 'Pass the full published commit for the Case C evidence report.');
const evidence = { type: reviewDispute ? 'test-report' : 'source', repository: 'luch91/arkhai-work-agreements', commitSha: pin,
  path: hosted ? `evidence/reference-orders/${runId}-probe.json` : disputed
    ? runId ? 'app/public/evidence/idempotency-check.json' : 'compat/studio-next/evidence/phase-two-deficient-order-report.json'
    : 'test/order-service.test.mjs' };
const reference = `https://raw.githubusercontent.com/${evidence.repository}/${pin}/${evidence.path}`;
const source = await fetch(reference, { signal: AbortSignal.timeout(20_000) });
assert.equal(source.status, 200, 'The contracted deliverable must be accessible before funding.');
const sourceBytes = new Uint8Array(await source.arrayBuffer());
assert(sourceBytes.length > 0 && sourceBytes.length <= 262144);
const sourceHash = sha256(sourceBytes);

let terms;
try { terms = JSON.parse(await readFile(planPath, 'utf8')); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  const tomorrow = Math.ceil(Date.now() / 1000) * 1000 + (reclaim ? 5 * 60_000 : 86400000);
  terms = { fulfiller: roles.fulfiller,
    task: reclaim ? `Thesmia expiry reclaim: ${runId}` : hosted ? `Thesmia hosted reference order review: ${runId}` : disputed ? runId ? `Thesmia hosted rejection: ${runId}` : 'Thesmia v3 Case C: deduplicate simultaneous retry requests in the order-service fixture.'
      : runId ? `Thesmia settlement console live check: ${runId}` : 'Thesmia v3 Case A: deliver the commit-pinned order-service regression test.',
    deliverables: [reference], criteria: hosted ? [
      'For the deployed reference orders API, simultaneous requests with the same idempotency key and payload must return one order ID and leave exactly one persisted order.',
      'The submitted evidence must identify the tested deployment and demonstrate that the result came from the hosted API and its authoritative D1 store rather than a local SQLite fixture.',
    ] : [reclaim ? 'After the actual escrow expiry, only the payer may reclaim exactly 1 test USDC without a fulfilment or collection.' : disputed
      ? 'Two overlapping submissions with the same idempotency key and payload must persist exactly one row and return the same order ID.'
      : 'Provide the exact immutable test source and retain its verified content hash.'],
    evidenceRequirements: 'Supply the agreed immutable GitHub evidence and retain its verified content hash.',
    disputeProcedure: 'Send disputed work to Counsel for adjudication.',
    ...(reviewDispute && { settlementMode: 'rejection-refund' }),
    deadline: new Date(tomorrow).toISOString(), expiry: new Date(tomorrow + (reclaim ? 40 * 60_000 : 6 * 86400000)).toISOString() };
  await writeFile(planPath, JSON.stringify(terms, null, 2) + '\n', { flag: 'wx', flush: true });
}
assert.equal(terms.deliverables[0], reference, 'The supplied evidence commit must match the saved signed plan.');

const sessions = {};
async function api(path, role, input, action, refresh = true) {
  let response;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      response = await fetch(`${endpoint}/api/${path}`, { redirect: 'error', signal: AbortSignal.timeout(45_000),
        method: input === undefined ? 'GET' : 'POST',
        headers: { ...(sessions[role] && { authorization: `Bearer ${sessions[role]}` }),
          ...(input !== undefined && { 'content-type': 'application/json', 'idempotency-key': `${tag}-${action}` }) },
        ...(input !== undefined && { body: JSON.stringify(input) }) });
      break;
    } catch (error) {
      if (attempt === 2 || !['ECONNRESET', 'UND_ERR_CONNECT_TIMEOUT', 'ETIMEDOUT', 'TimeoutError']
        .includes(error.cause?.code ?? error.name)) throw error;
      await delay((attempt + 1) * 1000);
    }
  }
  const result = await response.json();
  if (response.status === 401 && refresh && !path.startsWith('auth/')) {
    await signIn(role);
    return api(path, role, input, action, false);
  }
  assert(response.ok, `${path} returned HTTP ${response.status}: ${result.error ?? 'unknown error'}`);
  return result;
}
async function signIn(role) {
  const signer = signers[role];
  const challenge = await api('auth/challenge', role, { wallet: signer.address }, 'challenge');
  assert(challenge.message.includes(`\nOrigin: ${origin}\n`), 'Challenge origin does not match the selected case.');
  const session = await api('auth/verify', role,
    { id: challenge.id, signature: await signer.signMessage({ message: challenge.message }) }, 'session');
  sessions[role] = session.token;
}
for (const role of Object.keys(signers)) await signIn(role);

const created = await api('agreements', 'payer', terms, 'create');
const id = created.id;
assert(id && id !== '6f61265a-56d1-4988-942b-ce976c56cba0');
const path = `agreements/${id}`;
console.log(JSON.stringify({ id, termsHash: created.version.hash, sourceHash }));

async function current() {
  const snapshot = await api(path, 'payer');
  const agreement = snapshot.agreement;
  for (const role of Object.keys(signers)) assert.equal(agreement[role], roles[role].toLowerCase());
  assert.equal(agreement.version.hash, created.version.hash);
  assert.deepEqual(agreement.version.terms.payment, { chainId: 11155111, token: USDC.toLowerCase(), amount: AMOUNT });
  return snapshot;
}
async function acceptAction(role, action, message) {
  const messages = await api(`${path}/messages`, role);
  assert.equal(messages[action], message, 'The hosted signature request must exactly bind the intended agreement.');
  await api(`${path}/${action}`, role, { signature: await signers[role].signMessage({ message }) }, action);
}
async function payment(step, role) {
  const operator = fileURLToPath(new URL('./agent-payment.mjs', import.meta.url));
  const journal = join(vault, `${runLabel}-${step}.json`);
  for (let attempt = 0; attempt < 45; attempt++) {
    const result = spawnSync(process.execPath, ['--use-system-ca', operator, endpoint, id, step, journal], { encoding: 'utf8', timeout: 180_000,
      env: { ...process.env, SEPOLIA_OPERATOR_KEY: keys[role], SEPOLIA_MAX_GAS_WEI: '100000000000000',
        SEPOLIA_RPC_URL: 'https://ethereum-sepolia-rpc.publicnode.com', SEPOLIA_VERIFY_RPC_URL: 'https://sepolia.gateway.tenderly.co' } });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.status === 0) return;
    const hasJournal = await readFile(journal, 'utf8').then(() => true).catch(error => {
      if (error.code === 'ENOENT') return false;
      throw error;
    });
    const transient = result.error?.code === 'ETIMEDOUT'
      || /TimeoutError|UND_ERR_CONNECT_TIMEOUT|ECONNRESET|HTTP 5(?:02|03|04)/.test(result.stderr ?? '');
    assert(result.status === 2 || result.stderr?.includes('Independent finality verification is pending') || (hasJournal && transient),
      `Stop automatic retries for ${step} (exit ${result.status}): ${(result.stderr ?? '').slice(-1200)} Reconcile the payment journal.`);
    await delay(30_000);
  }
  throw new Error(`Finality wait ended for ${step}. Resume with the same journal.`);
}

async function awaitCaseAFunding() {
  const reader = createPublicClient({ transport: http('https://sepolia.gateway.tenderly.co', { timeout: 15000, retryCount: 1 }) });
  assert.equal(await reader.getChainId(), 11155111);
  if (runId) {
    for (let attempt = 0; attempt < 120; attempt++) {
      const currentCase = await current();
      if (currentCase.jobs.some(job => job.kind === 'payment:approve')) return;
      const allowance = await reader.readContract({ address: USDC, abi: parseAbi(['function allowance(address,address) view returns (uint256)']),
        functionName: 'allowance', args: [roles.payer, contracts.escrow] });
      if (allowance === 0n) return;
      console.log(JSON.stringify({ id, waitingForSharedAllowance: allowance.toString(), action: 'No payment reserved or signed' }));
      await delay(30_000);
    }
    throw new Error('Another case still owns the shared exact-amount allowance. Resume with the same run ID after its funding consumes it.');
  }
  const aJournal = join(vault, 'phase-two-case-a-fund.json');
  for (let attempt = 0; attempt < 120; attempt++) {
    const journal = await readFile(aJournal, 'utf8').then(JSON.parse).catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (journal) {
      const receipt = await reader.getTransactionReceipt({ hash: journal.hash }).catch(error => {
        if (error.name === 'TransactionReceiptNotFoundError') return null;
        throw error;
      });
      if (receipt && (await reader.getBlock({ blockTag: 'finalized' })).number >= receipt.blockNumber) {
        assert.equal(receipt.status, 'success', 'Resolve Case A funding before reserving another allowance.');
        assert.equal((await reader.getBlock({ blockNumber: receipt.blockNumber })).hash, receipt.blockHash);
        const allowance = await reader.readContract({ address: USDC, abi: parseAbi(['function allowance(address,address) view returns (uint256)']),
          functionName: 'allowance', args: [roles.payer, contracts.escrow] });
        const priorCaseCReservation = (await current()).jobs.some(job => job.kind === 'payment:approve');
        assert(allowance === 0n || priorCaseCReservation, 'The Case A token allowance was not consumed.');
        return;
      }
    }
    await delay(30000);
  }
  throw new Error('Case A funding is still pending. Resume Case C after the original funding hash has finalized.');
}

let { agreement } = await current();
if (agreement.state === 'draft') await acceptAction('payer', 'propose', termsMessage(origin, agreement, 'payer'));
({ agreement } = await current());
if (agreement.state === 'proposed') await acceptAction('fulfiller', 'accept', termsMessage(origin, agreement, 'fulfiller'));
if (stage === 'prepare') {
  assert.equal((await current()).agreement.state, 'accepted');
  process.exit(0);
}
if ((await current()).agreement.state === 'accepted') {
  if (reviewDispute) await awaitCaseAFunding();
  await payment('approve', 'payer');
}
if ((await current()).agreement.state === 'token_approved') await payment('fund', 'payer');
if (reclaim) {
  let snapshot = await current();
  if (snapshot.agreement.state === 'funded') {
    assert(!snapshot.agreement.fulfilment && !snapshot.agreement.settlement);
    while (Date.now() < Date.parse(snapshot.agreement.version.terms.expiry)) {
      console.log(JSON.stringify({ id, state: snapshot.agreement.state, waitingForExpiry: snapshot.agreement.version.terms.expiry }));
      await delay(Math.min(30_000, Date.parse(snapshot.agreement.version.terms.expiry) - Date.now()));
      snapshot = await current();
    }
    await payment('refund', 'payer');
  }
  const final = await current();
  assert.equal(final.agreement.state, 'refunded');
  assert.equal(final.events.filter(event => event.action === 'verified:payment:refund').length, 1);
  assert.equal(final.agreement.fulfilment, undefined);
  console.log(JSON.stringify({ id, state: final.agreement.state, settlement: final.agreement.settlement, expiry: final.agreement.version.terms.expiry }));
  process.exit(0);
}
if ((await current()).agreement.state === 'funded') {
  await api(`${path}/fulfil`, 'fulfiller', { statement: hosted
    ? 'I submit the hosted retry report for this deployed reference service and claim that its source and observed persisted counts meet the agreed criteria.'
    : disputed ? 'The submitted implementation deduplicates sequential repeats. I am submitting the pinned test report for review.'
    : 'Delivered the agreed immutable order-service regression test source.',
    deliverables: [reference] }, 'fulfil');
}
if ((await current()).agreement.state === 'fulfilment_pending') await payment('fulfilment', 'fulfiller');
({ agreement } = await current());
if (agreement.state === 'under_review') {
  if (!agreement.evidence.some(item => item.reference === reference)) await api(`${path}/evidence`, 'fulfiller', evidence, 'evidence');
  if (reviewDispute && runId) {
    const report = JSON.parse(new TextDecoder().decode(sourceBytes));
    const implementationCommit = report.deployedSourceCommit ?? report.sourceCommit;
    assert(/^[a-f0-9]{40}$/.test(implementationCommit ?? ''), 'The retained report must bind a full implementation commit.');
    for (const [label, item] of (hosted ? [
      ['d1-audit', { type: 'source', repository: evidence.repository, commitSha: pin, path: `evidence/reference-orders/${runId}-d1-audit.json` }],
      ['implementation', { type: 'source', repository: evidence.repository, commitSha: implementationCommit, path: 'reference-orders/worker.mjs' }],
    ] : [
      ['review', { type: 'source', repository: evidence.repository, commitSha: pin, path: 'app/public/evidence/review-and-ci.json' }],
      ['implementation', { type: 'source', repository: evidence.repository, commitSha: implementationCommit, path: 'fixtures/order-service/deficient-orders.mjs' }],
    ])) {
      const itemReference = `https://raw.githubusercontent.com/${item.repository}/${item.commitSha}/${item.path}`;
      const snapshot = await current();
      if (!snapshot.agreement.evidence.some(record => record.reference === itemReference)) {
        await api(`${path}/evidence`, 'fulfiller', item, `evidence-${label}`);
      }
    }
  }
  ({ agreement } = await current());
  assert(agreement.evidence.some(item => item.reference === reference && item.verificationStatus === 'verified'
    && item.submittedBy === agreement.fulfiller && item.fulfilmentHash === agreement.fulfilment.hash && item.contentHash === sourceHash),
  'Payer acceptance requires the independently matched deliverable and verified evidence.');
  if (reviewDispute) {
    await api(`${path}/dispute`, 'payer', { objection: hosted
      ? 'Simultaneous client dispatch alone does not prove server execution overlapped. Judge whether the hosted responses, source constraint and independent D1 row counts satisfy the exact signed agreement.'
      : 'The pinned report shows two 201 responses, different order IDs and two persisted rows for overlapping same-key requests in the submitted deficient implementation. The positive tests concern a different, corrected implementation. They do not prove the deficient submission satisfies the only acceptance criterion.' }, 'dispute');
  } else await acceptAction('payer', 'accept-work', reviewMessage(origin, agreement));
}
if (reviewDispute) {
  if ((await current()).agreement.state === 'disputed') {
    await api(`${path}/respond`, 'fulfiller', { response: hosted
      ? 'The pinned hosted report records same-key requests and returned IDs; the independent D1 audit records persisted counts. The source and report identify the deployment, and the report states the timing limitation.'
      : 'Sequential repeats returned one order ID. The overlapping result in the same immutable report is 2 persisted orders and remains unfixed.' }, 'respond');
  }
  for (let attempt = 0; attempt < 100; attempt++) {
    const snapshot = await current();
    if (snapshot.agreement.state !== 'assessment_pending') break;
    const active = snapshot.jobs.find(job => job.kind === 'assessment');
    assert.notEqual(active?.status, 'blocked', `Assessment needs recovery: ${active?.last_error}`);
    await api(`${path}/poll`, 'payer', {}, 'poll');
    await delay(30_000);
  }
  const snapshot = await current();
  assert(snapshot.agreement.decision?.outcome, 'Stop if an independently verified decision has not been recorded.');
  if (hosted && snapshot.agreement.decision.outcome === 'INDETERMINATE') {
    assert.equal(snapshot.agreement.state, 'manual_review');
    assert(!snapshot.jobs.some(job => ['payment:arbitrate', 'payment:collect', 'payment:refund-claim',
      'payment:authorise-refund', 'payment:refund-on-rejection'].includes(job.kind)),
    'No settlement may be reserved for inconclusive evidence.');
    console.log(JSON.stringify({ id, state: snapshot.agreement.state, outcome: 'INDETERMINATE',
      settlementAction: null }));
    process.exit(0);
  }
  if (hosted && snapshot.agreement.decision.outcome === 'FULFILLED') {
    if (snapshot.agreement.state === 'release_ready') await payment('arbitrate', 'oracle');
    if ((await current()).agreement.state === 'arbitrated') await payment('collect', 'fulfiller');
  } else {
    assert.equal(snapshot.agreement.decision.outcome, 'NOT_FULFILLED');
    if (snapshot.agreement.state === 'refund_ready') await payment('refund-claim', 'payer');
    if ((await current()).agreement.state === 'refund_claimed') await payment('authorise-refund', 'oracle');
    if ((await current()).agreement.state === 'refund_authorised') await payment('refund-on-rejection', 'payer');
  }
} else {
  if ((await current()).agreement.state === 'release_ready') await payment('arbitrate', 'oracle');
  if ((await current()).agreement.state === 'arbitrated') await payment('collect', 'fulfiller');
}
const final = await current();
const rejected = disputed || hosted && final.agreement.decision?.outcome === 'NOT_FULFILLED';
assert.equal(final.agreement.state, rejected ? 'refunded' : 'settled');
const checkedActions = rejected ? ['verified:assessment', 'verified:payment:refund-on-rejection']
  : hosted ? ['verified:assessment', 'verified:payment:collect'] : ['accept-work', 'verified:payment:collect'];
for (const action of checkedActions) assert.equal(final.events.filter(event => event.action === action).length, 1, action);
console.log(JSON.stringify({ id, agreement: final.agreement, events: final.events.map(({ action, revision }) => ({ action, revision })) }, null, 2));
