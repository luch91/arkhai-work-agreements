import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, http, parseAbi, verifyMessage } from 'viem';
import { sepolia } from 'viem/chains';
import { deployments, mapDecision, verifyAssessmentCall } from '../app/assessment.mjs';
import { AMOUNT, disputeEvidenceBinding, reviewMessage, termsMessage, USDC, verifyDisputeOpening } from '../app/domain.mjs';
import { boundedBytes } from '../app/evidence-intake.mjs';
import { bindCounselCase } from '../src/adjudication-case.mjs';
import { sha256 } from '../src/evidence.mjs';
import { verifyPayment } from '../app/payment.mjs';
import { readAdjudication } from '../compat/studio-next/read-adjudication.mjs';
import { createClient, isSuccessful, studioDevnet } from '../compat/studio-next/worker-sdk.mjs';

const [scenario, id, outputPath] = process.argv.slice(2);
assert(['a', 'c', 'expiry', 'hosted'].includes(scenario) && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id ?? ''),
  'Usage: node scripts/verify-phase-two-settlement.mjs <a|c|expiry|hosted> <agreement-id> [output.json]');
assert.notEqual(id, '6f61265a-56d1-4988-942b-ce976c56cba0');
const refund = scenario === 'c';
const hosted = scenario === 'hosted';
const adjudicated = refund || hosted;
const expired = scenario === 'expiry';
const localRefund = refund && process.env.THESMIA_VERIFY_HOSTED !== '1';
const signatureOrigin = hosted ? 'http://127.0.0.1:8797' : localRefund ? 'http://127.0.0.1:8796' : 'https://arkhai-work-agreements.uhlor-metreome.workers.dev';
const workdir = fileURLToPath(new URL('../', import.meta.url));
const wrangler = join(workdir, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const vault = join(process.env.LOCALAPPDATA, 'ArkhaiWorkAgreements-Testnet');
const storage = hosted ? ['--local', '--config', join(vault, 'phase-two-hosted-wrangler.json'),
  '--persist-to', join(vault, 'phase-two-hosted-worker')] : localRefund ? ['--local', '--config', join(vault, 'phase-two-case-c-wrangler.json'),
  '--persist-to', join(vault, 'phase-two-case-c-worker')] : ['--remote'];
const sql = `SELECT revision,action,actor,request_key,snapshot FROM agreement_events WHERE agreement_id='${id}' ORDER BY revision;
  SELECT id,kind,intent,receipt,status,tx_hash FROM jobs WHERE agreement_id='${id}' ORDER BY rowid;`;
const [events, jobs] = JSON.parse(execFileSync(process.execPath, [wrangler, 'd1', 'execute', 'arkhai-work-agreements',
  ...storage, '--json', '--command', sql], { cwd: workdir, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
assert(events.success && jobs.success);
const timeline = events.results;
const agreement = JSON.parse(timeline.at(-1).snapshot);
assert.equal(agreement.state, refund || expired ? 'refunded' : 'settled');
for (const role of ['payer', 'fulfiller']) {
  assert(await verifyMessage({ address: agreement[role], message: termsMessage(signatureOrigin, agreement, role),
    signature: agreement.signatures[role] }), `The accepted terms signature does not match the ${role}.`);
}
const expectedSteps = expired ? ['approve', 'fund', 'refund'] : refund ? ['approve', 'fund', 'fulfilment', 'refund-claim', 'authorise-refund', 'refund-on-rejection']
  : ['approve', 'fund', 'fulfilment', 'arbitrate', 'collect'];
const endpoint = process.env.SEPOLIA_VERIFY_RPC_URL || 'https://sepolia.gateway.tenderly.co';
const payment = createPublicClient({ chain: sepolia, transport: http(endpoint, { timeout: 15000, retryCount: 1 }) });
const receipts = {};
for (const step of expectedSteps) {
  const jobsForStep = jobs.results.filter(item => item.kind === `payment:${step}`);
  assert.equal(jobsForStep.length, 1, `Expected one reserved ${step} operation.`);
  const [job] = jobsForStep;
  const proofEvents = timeline.filter(item => item.request_key === `verified:${job.id}`);
  assert.equal(proofEvents.length, 1, `Expected one ${step} verification event.`);
  assert.equal(job.status, 'verified');
  const before = timeline.find(item => item.revision === proofEvents[0].revision - 1);
  const proof = await verifyPayment({}, JSON.parse(before.snapshot), JSON.parse(job.intent), job.tx_hash, payment);
  assert(proof && !proof.reverted);
  assert.deepEqual(proof, JSON.parse(job.receipt));
  receipts[step] = proof;
}
const beneficiary = refund || expired ? agreement.payer : agreement.fulfiller;
const block = BigInt(agreement.settlement.block);
const abi = parseAbi(['function balanceOf(address) view returns (uint256)']);
const [before, after] = await Promise.all([block - 1n, block].map(blockNumber =>
  payment.readContract({ address: USDC, abi, functionName: 'balanceOf', args: [beneficiary], blockNumber })));
assert.equal(after - before, BigInt(AMOUNT));
const evidence = { verifiedAt: new Date().toISOString(), runtime: process.version,
  sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: workdir, encoding: 'utf8' }).trim(),
  scenario, id, revision: agreement.revision, state: agreement.state, termsHash: agreement.version.hash,
  ...(hosted && { terms: agreement.version.terms, termsSignatures: agreement.signatures }),
  termsSignaturesVerified: true, escrowUid: agreement.escrow.uid, fulfilmentUid: agreement.fulfilment?.uid ?? null, evidence: agreement.evidence,
  receipts, balance: { beneficiary, before, after, amount: after - before }, events: timeline.map(({ revision, action, actor }) => ({ revision, action, actor })) };
if (adjudicated) {
  const assessments = jobs.results.filter(job => job.kind === 'assessment');
  assert.equal(assessments.length, 1);
  assert.equal(assessments[0].status, 'verified');
  assert.equal(assessments[0].tx_hash, agreement.decision.txHash);
  const { active, evidenceManifest } = JSON.parse(assessments[0].intent);
  const reader = createClient({ chain: studioDevnet });
  const proof = await readAdjudication(reader, { address: deployments.supervisor, signer: deployments.signer,
    transactionId: agreement.decision.txHash, canonicalInput: active.canonicalInput });
  assert.equal(proof.inputHash, agreement.decision.inputHash);
  assert.equal(proof.input.escrowUid, agreement.escrow.uid);
  assert.equal(proof.input.fulfillmentUid, agreement.fulfilment.uid);
  verifyDisputeOpening(agreement);
  const bound = bindCounselCase({ canonical: agreement.dispute.frozen.canonical,
    snapshotHash: agreement.dispute.frozen.hash, expected: disputeEvidenceBinding(agreement),
    terms: agreement.version.canonical, fulfilment: agreement.fulfilment.canonical,
    evidenceReferences: evidenceManifest.map(item => item.reference) });
  for (const field of ['chainId', 'escrowUid', 'fulfillmentUid', 'demand', 'policyVersion', 'evidenceReferences']) {
    assert.deepEqual(proof.input[field], bound[field], `Counsel ${field} differs from the frozen case.`);
  }
  const submission = JSON.parse(proof.input.fulfillment);
  for (const [field, value] of Object.entries(JSON.parse(bound.fulfillment))) assert.deepEqual(submission[field], value);
  assert.deepEqual(submission.evidenceManifest, evidenceManifest);
  evidence.evidenceRetrievals = [];
  for (const item of evidenceManifest) {
    const frozen = agreement.dispute.frozen;
    assert(JSON.parse(frozen.canonical).evidence.some(record => record.id === item.id
      && record.reference === item.reference && record.contentHash === item.contentHash));
    let response = await fetch(item.reference, { signal: AbortSignal.timeout(20000), redirect: 'error' }).catch(() => null);
    const originalStatus = response?.status ?? 'transport_error';
    let retrievedFrom = item.reference;
    if (originalStatus !== 200) {
      assert(['transport_error', 404, 429, 500, 502, 503, 504].includes(originalStatus), 'Unexpected source access failure.');
      retrievedFrom = `https://thesmia.pages.dev/evidence/archive/${item.contentHash.slice(2)}.txt`;
      response = await fetch(retrievedFrom, { signal: AbortSignal.timeout(20000), redirect: 'error' });
    }
    assert.equal(response.status, 200, `Frozen evidence is unavailable at ${retrievedFrom}`);
    assert.equal(sha256(await boundedBytes(response, 12000)), item.contentHash);
    evidence.evidenceRetrievals.push({ id: item.id, originalReference: item.reference, originalStatus,
      retrievedFrom, matchedContentHash: item.contentHash });
  }
  assert.equal(proof.decision.verdict, hosted ? 'approve' : 'reject');
  assert.equal(mapDecision(proof.decision, agreement, evidenceManifest).outcome, hosted ? 'FULFILLED' : 'NOT_FULFILLED');
  assert.equal(timeline.filter(event => event.action === 'verified:assessment').length, 1);
  assert.equal(await reader.getChainId(), deployments.chainId);
  const question = JSON.stringify({ agreement: agreement.id, snapshot: agreement.dispute.frozen.hash,
    criteria: agreement.version.terms.criteria, objection: agreement.dispute.objection,
    response: agreement.dispute.response,
    question: 'Does the fulfiller response resolve the objection against every listed acceptance criterion?' });
  const signals = agreement.decision.assessments;
  assert.deepEqual(Object.keys(signals).sort(), ['dissensus', 'open', 'resolve']);
  evidence.assessmentReplays = {};
  for (const phase of ['dissensus', 'open', 'resolve']) {
    const signal = signals[phase];
    const address = phase === 'dissensus' ? deployments.dissensus : deployments.escalating;
    assert.equal(signal.address.toLowerCase(), address.toLowerCase());
    assert.equal(signal.chainId, deployments.chainId);
    assert.equal(signal.evidenceHash, agreement.dispute.frozen.hash);
    assert(Number.isSafeInteger(signal.recordId) && signal.recordId >= 0);
    const receipt = await reader.getTransaction({ hash: signal.hash });
    const returned = verifyAssessmentCall(receipt, signal.hash, { address,
      functionName: phase === 'open' ? 'open_dispute' : 'resolve',
      args: [phase === 'resolve' ? signals.open.recordId : question] });
    const record = JSON.parse(await reader.readContract({ address, functionName: 'get',
      args: [signal.recordId], transactionHashVariant: 'latest-final' }));
    assert.equal(record.question, question);
    if (phase === 'open') assert.equal(returned, signal.recordId);
    else {
      assert.equal(record.verdict, returned);
      assert.deepEqual(record, signal.result);
    }
    if (phase !== 'dissensus') assert.equal(Number(record.stake), 0);
    evidence.assessmentReplays[phase] = { hash: signal.hash, address, recordId: signal.recordId,
      finalized: receipt.statusName, result: record };
  }
  evidence.counsel = { receiptStatus: proof.receipt.statusName, ...agreement.decision };
} else if (expired) {
  assert(!agreement.fulfilment, 'Expiry proof must preserve the absence of a fulfilment.');
  assert.equal(timeline.filter(event => event.action === 'verified:payment:refund').length, 1);
  const blockTimestamp = (await payment.getBlock({ blockNumber: block })).timestamp;
  assert(blockTimestamp >= BigInt(Date.parse(agreement.version.terms.expiry) / 1000));
  evidence.expiry = agreement.version.terms.expiry;
  evidence.refundTimestamp = blockTimestamp.toString();
} else {
  const [acceptance, ...duplicates] = timeline.filter(event => event.action === 'accept-work');
  assert(acceptance && duplicates.length === 0);
  assert.equal(acceptance.actor, agreement.payer);
  const message = reviewMessage('https://arkhai-work-agreements.uhlor-metreome.workers.dev', agreement);
  assert(await verifyMessage({ address: agreement.payer, message, signature: agreement.acceptance.signature }));
  evidence.acceptance = { revision: acceptance.revision, message, ...agreement.acceptance };
}
const serialized = JSON.stringify(evidence, (_, value) => typeof value === 'bigint' ? value.toString() : value, 2);
if (outputPath) await writeFile(outputPath, serialized + '\n');
console.log(serialized);
