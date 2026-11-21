import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { abi } from 'genlayer-js';
import { readAdjudication } from '../read-adjudication.mjs';

const proof = JSON.parse(await readFile(new URL('../evidence/deficient-fix.json', import.meta.url), 'utf8'));
const input = JSON.parse(proof.canonicalInput);
const args = [proof.inputHash, BigInt(input.chainId), input.escrowUid, input.fulfillmentUid,
  input.demand, input.fulfillment, JSON.stringify(input.evidenceReferences), input.policyVersion];

function observation(overrides = {}, decision = proof.decision, method = 'evaluate', parameters = args) {
  const calldata = abi.calldata.encode(abi.calldata.makeCalldataObject(method, parameters));
  return {
    getChainId: async () => 61997,
    getTransaction: async () => ({ hash: proof.transactionId, statusName: 'FINALIZED', txExecutionResultName: 'FINISHED_WITH_RETURN',
      to_address: proof.address, from_address: proof.signer, leader_only: false,
      tx_data: abi.transactions.serialize([calldata, false]), ...overrides }),
    readContract: async () => JSON.stringify(decision),
  };
}

test('verifies the RC calldata and matching finalized decision', async () => {
  const result = await readAdjudication(observation(), proof);
  assert.equal(result.inputHash, proof.inputHash);
  assert.equal(result.decision.verdict, 'reject');
});

test('rejects a pending, unsuccessful, or misbound transaction and an unrelated stored decision', async () => {
  await assert.rejects(readAdjudication(observation({ statusName: 'ACCEPTED' }), proof), /finalized/);
  await assert.rejects(readAdjudication(observation({ txExecutionResultName: 'FINISHED_WITH_ERROR' }), proof), /finalized/);
  await assert.rejects(readAdjudication(observation({}, proof.decision, 'evaluate_bytes'), proof), /calldata/);
  const substituted = [...args];
  substituted[2] = input.fulfillmentUid;
  await assert.rejects(readAdjudication(observation({}, proof.decision, 'evaluate', substituted), proof), /calldata/);
  await assert.rejects(readAdjudication(observation({}, { ...proof.decision, input_hash: input.escrowUid }), proof), /Stored decision/);
});
