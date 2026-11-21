import { createClient, decodeInputData, isSuccessful } from 'genlayer-js';
import { studioDevnet } from 'genlayer-js/chains';
import { sha256 } from '../../src/evidence.mjs';

export async function readAdjudication(client, { address, signer, transactionId, canonicalInput }) {
  if (await client.getChainId() !== 61997) throw new Error('Expected Studio-dev chain 61997.');
  const input = JSON.parse(canonicalInput);
  if (input.chainId !== 11155111) throw new Error('Expected a Sepolia settlement envelope.');
  const inputHash = sha256(canonicalInput);
  const receipt = await client.getTransaction({ hash: transactionId });
  if (receipt.hash !== transactionId || receipt.statusName !== 'FINALIZED' || !isSuccessful(receipt)
      || receipt.to_address?.toLowerCase() !== address.toLowerCase()
      || receipt.from_address?.toLowerCase() !== signer.toLowerCase() || receipt.leader_only) {
    throw new Error('The expected supervisor and signer must have a successful finalized transaction.');
  }
  const raw = receipt.tx_data;
  if (typeof raw !== 'string' || !/^(?:0x)?(?:[0-9a-f]{2})+$/i.test(raw)) throw new Error('Missing transaction calldata.');
  const decoded = decodeInputData(raw.startsWith('0x') ? raw : `0x${raw}`, address);
  const call = decoded?.callData;
  const args = call instanceof Map ? call.get('args') : undefined;
  const expected = [inputHash, BigInt(input.chainId), input.escrowUid, input.fulfillmentUid,
    input.demand, input.fulfillment, JSON.stringify(input.evidenceReferences), input.policyVersion];
  if (decoded?.type !== 'call' || decoded.leaderOnly || !(call instanceof Map) || call.get('') !== 'evaluate'
      || call.has('kwargs')
      || !Array.isArray(args) || args.length !== expected.length || expected.some((value, index) => value !== args[index])) {
    throw new Error('Transaction calldata does not bind the expected adjudication case.');
  }
  const decision = JSON.parse(await client.readContract({ address, functionName: 'get_decision', args: [inputHash],
    transactionHashVariant: 'latest-final' }));
  if (decision?.input_hash !== inputHash || decision.policy_version !== input.policyVersion
      || !['approve', 'reject', 'undetermined'].includes(decision.verdict)) {
    throw new Error('Stored decision does not match the expected hash and policy.');
  }
  return { inputHash, input, decision, receipt };
}

export async function getAdjudication(query) {
  return readAdjudication(createClient({ chain: studioDevnet }), query);
}
