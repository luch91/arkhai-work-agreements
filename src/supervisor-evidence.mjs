import { decodeInputData } from 'genlayer-js';
import { isDeepStrictEqual } from 'node:util';
import { sha256 } from './evidence.mjs';

const HASH = /^0x[0-9a-f]{64}$/i;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const VERDICTS = new Set(['approve', 'reject', 'undetermined']);

export async function readVerifiedSupervisorDecision(client, { address, transactionId, envelope, submitter }) {
  if (!ADDRESS.test(address) || !ADDRESS.test(submitter) || !HASH.test(transactionId)
      || !HASH.test(envelope.inputHash)) {
    throw new TypeError('Expected a supervisor, submitter, transaction and input hash.');
  }
  if (typeof envelope.canonicalInput !== 'string' || sha256(envelope.canonicalInput) !== envelope.inputHash
      || !isDeepStrictEqual(JSON.parse(envelope.canonicalInput), envelope.input)) {
    throw new Error('The supervision input does not match its canonical bytes and hash.');
  }
  if (await client.getChainId() !== 61999) {
    throw new Error('Expected GenLayer Studionet chain ID 61999.');
  }
  const transaction = await client.request({
    method: 'eth_getTransactionByHash',
    params: [transactionId],
  });
  if (!transaction || transaction.hash?.toLowerCase() !== transactionId.toLowerCase()
      || transaction.to_address?.toLowerCase() !== address.toLowerCase()
      || transaction.from_address?.toLowerCase() !== submitter.toLowerCase()) {
    throw new Error('The transaction is missing or belongs to another supervisor or submitter.');
  }
  if (transaction.status !== 'FINALIZED') {
    return { status: 'pending', transactionStatus: transaction.status, transactionId };
  }
  const leaderReceipt = transaction.consensus_data?.leader_receipt?.[0];
  if (transaction.leader_only || transaction.result_name !== 'MAJORITY_AGREE'
      || leaderReceipt?.execution_result !== 'SUCCESS') {
    throw new Error('The transaction did not complete with successful validator consensus.');
  }

  verifyEvaluationCall(transaction.tx_data, address, envelope);
  const raw = await client.readContract({
    address,
    functionName: 'get_decision',
    args: [envelope.inputHash],
    transactionHashVariant: 'latest-final',
  });
  const decision = JSON.parse(raw);
  if (decision?.input_hash !== envelope.inputHash || decision.policy_version !== envelope.input.policyVersion
      || !VERDICTS.has(decision.verdict) || typeof decision.reason !== 'string' || !decision.reason.trim()
      || !Array.isArray(decision.evidence_findings)
      || decision.evidence_findings.some(finding => (typeof finding === 'string' ? !finding.trim()
        : !finding || typeof finding !== 'object' || Array.isArray(finding)))) {
    throw new Error('The recorded decision does not match the expected hash, policy or decision format.');
  }

  return {
    status: 'verified',
    transactionId,
    inputHash: decision.input_hash,
    verdict: decision.verdict,
    reason: decision.reason,
    evidenceFindings: decision.evidence_findings,
  };
}

function verifyEvaluationCall(raw, address, { inputHash, input }) {
  if (typeof raw !== 'string' || !/^(?:0x)?(?:[0-9a-f]{2})+$/i.test(raw)) {
    throw new Error('The transaction calldata is missing.');
  }
  const decoded = decodeInputData(raw.startsWith('0x') ? raw : `0x${raw}`, address);
  const call = decoded?.callData;
  const actualArgs = call instanceof Map ? call.get('args') : undefined;
  const args = [
    inputHash,
    BigInt(input.chainId),
    input.escrowUid,
    input.fulfillmentUid,
    input.demand,
    input.fulfillment,
    JSON.stringify(input.evidenceReferences),
    input.policyVersion,
  ];
  if (decoded?.type !== 'call' || decoded.leaderOnly || !(call instanceof Map) || call.get('method') !== 'evaluate'
      || !Array.isArray(actualArgs) || actualArgs.length !== args.length
      || args.some((expected, index) => actualArgs[index] !== expected)) {
    throw new Error('The finalized transaction does not submit the expected supervision input.');
  }
}
