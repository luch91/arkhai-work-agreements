import { createAccount, createClient, decodeInputData, isSuccessful, studioDevnet } from '../compat/studio-next/worker-sdk.mjs';
import { verifyStudioNext } from '../compat/studio-next/network.mjs';
import { readAdjudication } from '../compat/studio-next/read-adjudication.mjs';
import { quoteOperation, submitQuotedOperation } from '../compat/studio-next/fees.mjs';
import counselProfile from '../compat/studio-next/profiles/counsel-fee-profile.json' with { type: 'json' };
import dissensusProfile from '../compat/studio-next/profiles/dissensus-fee-profile.json' with { type: 'json' };
import escalationProfile from '../compat/studio-next/profiles/escalating-fee-profile.json' with { type: 'json' };
import { bindCounselCase } from '../src/adjudication-case.mjs';
import { sha256, verifyDisputeEvidence } from '../src/evidence.mjs';
import { assert, disputeEvidenceBinding, HASH, verifyDisputeOpening } from './domain.mjs';
import { boundedBytes } from './evidence-intake.mjs';

export const deployments = {
  chainId: 61997,
  supervisor: '0x128fE3C122B87aFa280C7E29618401AE17760a23',
  signer: '0x762FF3b1946cc7e2bedC746c649A7CDF2D47A9f2',
  dissensus: '0x128394B37cA6E33f0b7711Ec6e87958568A36556',
  escalating: '0xa3dED11F25D11c71353b977Da36ebF8B040D2C65',
};

const profiles = { dissensus: dissensusProfile, open: escalationProfile, resolve: escalationProfile, counsel: counselProfile };
const balance = value => typeof value === 'bigint' ? value.toString() : value;
const reader = () => createClient({ chain: studioDevnet });
export function assessmentFundingAllowed(env, agreementId) {
  const authorised = String(env.STUDIO_NEXT_FUNDED_AGREEMENT ?? '').split(',').map(value => value.trim()).filter(Boolean);
  return authorised.length > 0 && authorised.length <= 20 && authorised.every(value => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value))
    && authorised.includes(agreementId);
}
const questionFor = agreement => JSON.stringify({
  agreement: agreement.id, snapshot: agreement.dispute.frozen.hash, criteria: agreement.version.terms.criteria,
  objection: agreement.dispute.objection, response: agreement.dispute.response,
  question: 'Does the fulfiller response resolve the objection against every listed acceptance criterion?',
});

async function verifiedEvidenceManifest(records) {
  if (!Array.isArray(records) || !records.length || records.length > 3
      || records.some(item => item.verificationStatus !== 'verified'
        || !item.id || !HASH.test(item.contentHash ?? '')
        || !item.reference.startsWith('https://raw.githubusercontent.com/'))) {
    return null;
  }
  const verification = await Promise.all(records.map(async record => {
    try {
      const response = await fetch(record.reference, { redirect: 'follow', headers: { 'user-agent': 'arkhai-work-agreements' },
        signal: AbortSignal.timeout(7000) });
      if (!response.ok) return false;
      const bytes = await boundedBytes(response, 12000);
      return sha256(bytes) === record.contentHash;
    } catch {
      return false;
    }
  }));
  return verification.every(Boolean) ? records.map(({ id, reference, contentHash }) => ({ id, reference, contentHash })) : null;
}

function write(address, functionName, args) {
  return { kind: 'write', address, functionName, args, payableValue: '0' };
}

async function prepare(client, agreement, state) {
  const question = questionFor(agreement);
  if (state.phase === 'dissensus') {
    return { operation: write(deployments.dissensus, 'resolve', [question]),
      first: String(await client.readContract({ address: deployments.dissensus, functionName: 'count', args: [], transactionHashVariant: 'latest-final' })) };
  }
  if (state.phase === 'open') return { operation: write(deployments.escalating, 'open_dispute', [question]) };
  if (state.phase === 'resolve') return { operation: write(deployments.escalating, 'resolve', [state.receipts.open.recordId]) };
  const { version, fulfilment, dispute } = agreement;
  const input = bindCounselCase({
    canonical: dispute.frozen.canonical, snapshotHash: dispute.frozen.hash,
    expected: disputeEvidenceBinding(agreement),
    terms: version.canonical, fulfilment: fulfilment.canonical, evidenceReferences: state.references,
  });
  const details = JSON.parse(input.fulfillment);
  const { dissensus, open, resolve } = state.receipts;
  input.fulfillment = JSON.stringify({ ...details, evidenceManifest: state.evidenceManifest, assessments: {
    dissensus: { ...dissensus, result: { verdict: dissensus.result.verdict, contested: dissensus.result.contested,
      dissensus_milli: dissensus.result.dissensus_milli, sample_size: dissensus.result.sample_size } },
    escalating: { ...resolve, openingHash: open.hash, result: { verdict: resolve.result.verdict, tier: resolve.result.tier } },
  }, findingsFormat: 'Return one object per criterion with criterion (one-based integer), result (met, unmet or uncertain), finding, evidence_references (exact supplied URLs), and limitation. Cite at least one supplied URL per criterion. Validators read test reports and do not execute the tests.' });
  assert(input.fulfillment.length <= 8000, 422, 'The bound case cannot fit in the existing Counsel interface.');
  const canonicalInput = JSON.stringify(input);
  const inputHash = sha256(canonicalInput);
  return { canonicalInput, operation: write(deployments.supervisor, 'evaluate', [inputHash, input.chainId,
    input.escrowUid, input.fulfillmentUid, input.demand, input.fulfillment, JSON.stringify(input.evidenceReferences), input.policyVersion]) };
}

export function verifyAssessmentCall(receipt, hash, operation) {
  const args = operation.args;
  const raw = receipt.tx_data;
  assert(receipt.hash === hash && receipt.statusName === 'FINALIZED' && isSuccessful(receipt)
    && receipt.to_address?.toLowerCase() === operation.address.toLowerCase()
    && receipt.from_address?.toLowerCase() === deployments.signer.toLowerCase()
    && !receipt.leader_only && BigInt(receipt.fees.userValue) === 0n && typeof raw === 'string',
  422, 'The assessment receipt does not match the verified preview deployment and signer.');
  const decoded = decodeInputData(raw.startsWith('0x') ? raw : `0x${raw}`, operation.address);
  const call = decoded?.callData;
  const observed = call instanceof Map ? call.get('args') : null;
  assert(decoded?.type === 'call' && !decoded.leaderOnly && call instanceof Map && !call.has('kwargs') && call.get('') === operation.functionName
    && Array.isArray(observed) && observed.length === args.length
    && observed.every((value, index) => value === (typeof args[index] === 'number' ? BigInt(args[index]) : args[index])),
  422, 'The assessment transaction arguments do not match the stored case.');
  const reported = receipt.consensus_data?.leader_receipt?.[0]?.result;
  assert(reported?.status === 'return' && typeof reported.payload?.readable === 'string', 422, 'The finalized assessment return value is unavailable.');
  return JSON.parse(reported.payload.readable);
}

const stored = async (client, address, id) => JSON.parse(await client.readContract({
  address, functionName: 'get', args: [id], transactionHashVariant: 'latest-final',
}));

async function signalResult(client, agreement, state, receipt, hash) {
  const operation = state.active.operation;
  const result = verifyAssessmentCall(receipt, hash, operation);
  const question = questionFor(agreement);
  const base = { chainId: deployments.chainId, address: operation.address, hash, evidenceHash: state.hash, result };
  if (state.phase === 'dissensus') {
    const end = Number(await client.readContract({ address: operation.address, functionName: 'count', args: [], transactionHashVariant: 'latest-final' }));
    const start = Number(state.active.first);
    assert(Number.isSafeInteger(start) && Number.isSafeInteger(end) && end > start && end - start <= 10,
      422, 'Dissensus record range requires operator verification.');
    const found = [];
    for (let id = start; id < end; id++) {
      const item = await stored(client, operation.address, id);
      if (item.question === question && item.verdict === result) found.push({ id, item });
    }
    assert(found.length === 1, 422, 'A unique Dissensus result could not be bound to the finalized question.');
    return { ...base, recordId: found[0].id, result: found[0].item };
  }
  const recordId = state.phase === 'open' ? result : state.receipts.open.recordId;
  assert(Number.isSafeInteger(recordId) && recordId >= 0, 422, 'EscalatingVerdict did not return a valid record identifier.');
  const record = await stored(client, operation.address, recordId);
  assert(record.question === question && Number(record.stake) === 0 && (state.phase === 'open' || record.verdict === result),
    422, 'The EscalatingVerdict record does not match the finalized transaction.');
  return { ...base, recordId, result: record };
}

export function mapDecision(result, agreement, evidenceManifest) {
  const outcome = { approve: 'FULFILLED', reject: 'NOT_FULFILLED', undetermined: 'INDETERMINATE' }[result.verdict];
  const byReference = new Map(evidenceManifest.map(item => [item.reference, item]));
  const findings = result.evidence_findings.map(item => {
    if (item && typeof item === 'object' && !Array.isArray(item)) return item;
    try { return JSON.parse(item); } catch { return null; }
  });
  const criteria = agreement.version.terms.criteria;
  const coverage = findings.length === criteria.length && new Set(findings.map(item => item?.criterion)).size === criteria.length
    && findings.every(item => item && Number.isInteger(item.criterion) && item.criterion >= 1 && item.criterion <= criteria.length
      && ['met', 'unmet', 'uncertain'].includes(item.result)
      && typeof item.finding === 'string' && item.finding.trim() && typeof item.limitation === 'string'
      && item.limitation.trim() && Array.isArray(item.evidence_references) && item.evidence_references.length > 0
      && new Set(item.evidence_references).size === item.evidence_references.length
      && item.evidence_references.every(reference => byReference.has(reference)));
  const verified = coverage ? findings.map(item => ({
    criterion: item.criterion, result: item.result, finding: item.finding, limitation: item.limitation,
    evidence: item.evidence_references.map(reference => byReference.get(reference)),
  })) : [];
  const consistent = outcome === 'FULFILLED' ? verified.every(item => item.result === 'met')
    : verified.some(item => item.result === 'unmet');
  if (!coverage || !consistent || outcome === 'INDETERMINATE') {
    return { outcome: 'INDETERMINATE', chainOutcome: outcome,
      reason: outcome === 'INDETERMINATE' ? result.reason : 'Criterion-level findings require manual review.',
      rawReason: result.reason, findings: verified };
  }
  return { outcome, reason: result.reason, findings: verified };
}

export async function advanceAssessment(env, agreement, job, persistIntent) {
  const existing = JSON.parse(job.intent);
  assert(existing.hash === agreement.dispute.frozen.hash, 422, 'Assessment snapshot hash mismatch.');
  verifyDisputeOpening(agreement);
  let frozen;
  try {
    const { canonical, hash } = agreement.dispute.frozen;
    frozen = verifyDisputeEvidence(canonical, hash, disputeEvidenceBinding(agreement));
  } catch {
    assert(false, 422, 'Assessment evidence does not match the bound dispute.');
  }
  assert(frozen.objection === agreement.dispute.objection && frozen.response === agreement.dispute.response,
    422, 'Assessment statements do not match the bound dispute.');
  const state = { phase: 'dissensus', receipts: {}, ...existing };
  if (!state.evidenceManifest) {
    state.evidenceManifest = await verifiedEvidenceManifest(frozen.evidence);
    if (!state.evidenceManifest) return { terminal: { outcome: 'INDETERMINATE', reason: 'Material evidence needs operator review before adjudication.', findings: [] } };
  }
  state.references = state.evidenceManifest.map(item => item.reference);
  const client = reader();
  await verifyStudioNext();
  if (job.tx_hash) {
    assert(state.active, 422, 'No stored operation exists for this transaction.');
    const receipt = await client.getTransaction({ hash: job.tx_hash });
    if (receipt.statusName !== 'FINALIZED') return { pending: true };
    if (state.phase === 'counsel') {
      assert(isSuccessful(receipt), 422, 'Counsel execution did not complete. Review the evidence and finalized transaction.');
      const proof = await readAdjudication(client, { address: deployments.supervisor, signer: deployments.signer,
        transactionId: job.tx_hash, canonicalInput: state.active.canonicalInput });
      return { terminal: { ...mapDecision(proof.decision, agreement, state.evidenceManifest),
        address: deployments.supervisor, chainId: deployments.chainId, txHash: job.tx_hash, inputHash: proof.inputHash,
        ...(agreement.version.terms.settlementMode === 'rejection-refund' && { binding: disputeEvidenceBinding(agreement) }),
        evidenceHash: state.hash, assessments: state.receipts, feeDeposit: balance(receipt.fees.deposit) } };
    }
    state.receipts[state.phase] = await signalResult(client, agreement, state, receipt, job.tx_hash);
    state.phase = { dissensus: 'open', open: 'resolve', resolve: 'counsel' }[state.phase];
    delete state.active;
    return { next: state };
  }

  if (state.active) return { recovery: true };
  if (!assessmentFundingAllowed(env, agreement.id)) return { configuration: true };
  const cap = BigInt(env.STUDIO_NEXT_MAX_FEE ?? '0');
  if (!HASH.test(env.STUDIO_NEXT_OPERATOR_KEY ?? '') || cap <= 0n) return { configuration: true };
  const account = createAccount(env.STUDIO_NEXT_OPERATOR_KEY);
  assert(account.address.toLowerCase() === deployments.signer.toLowerCase(), 422, 'The configured Studio-dev signer cannot submit to the pinned supervisor.');
  const authorised = await client.readContract({ address: deployments.supervisor, functionName: 'get_authorized_submitter',
    args: [], transactionHashVariant: 'latest-final' });
  assert(String(authorised).toLowerCase() === account.address.toLowerCase(), 422, 'The pinned supervisor does not recognise the configured signer.');
  state.active = await prepare(client, agreement, state);
  const operation = state.active.operation;
  const quote = await quoteOperation(client, operation, profiles[state.phase]);
  assert(quote.fees.feeValue <= cap, 422, 'The Studio-dev fee quote exceeds the authorised maximum.');
  assert(await persistIntent(state), 409, 'The assessment reservation expired. Reload its state.');
  const writer = createClient({ chain: studioDevnet, account });
  const hash = await submitQuotedOperation(writer, operation, quote, { maxFee: cap, maxPayableValue: 0n });
  assert(HASH.test(hash), 502, 'The SDK did not return a transaction hash.');
  return { hash };
}
