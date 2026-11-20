import assert from 'node:assert/strict';
import { test } from 'node:test';
import { abi } from 'genlayer-js';
import { sha256 } from '../src/evidence.mjs';
import { readVerifiedSupervisorDecision } from '../src/supervisor-evidence.mjs';

const hex = (digit, length) => `0x${digit.repeat(length)}`;
const address = hex('1', 40);
const transactionId = hex('2', 64);
const submitter = hex('3', 40);
const input = {
  chainId: 11155111,
  escrowUid: hex('5', 64),
  fulfillmentUid: hex('6', 64),
  demand: 'One order must survive concurrent retries.',
  fulfillment: 'The submitter provides the pinned CI report.',
  evidenceReferences: ['https://example.org/evidence.json'],
  policyVersion: 'counsel-1',
};
const canonicalInput = JSON.stringify(input);
const envelope = { input, canonicalInput, inputHash: sha256(canonicalInput) };
const args = [
  envelope.inputHash,
  BigInt(input.chainId),
  input.escrowUid,
  input.fulfillmentUid,
  input.demand,
  input.fulfillment,
  JSON.stringify(input.evidenceReferences),
  input.policyVersion,
];

function encode(method, calldataArgs, leaderOnly = false) {
  const { encode, makeCalldataObject } = abi.calldata;
  return abi.transactions.serialize([encode(makeCalldataObject(method, calldataArgs)), leaderOnly]);
}

function scenario() {
  const decision = {
    input_hash: envelope.inputHash,
    policy_version: input.policyVersion,
    verdict: 'undetermined',
    reason: 'The CI report could not be tied to the submitted revision.',
    evidence_findings: ['The commit SHA is missing from the report.'],
  };
  const transaction = {
    hash: transactionId,
    to_address: address,
    from_address: submitter,
    status: 'FINALIZED',
    result_name: 'MAJORITY_AGREE',
    leader_only: false,
    tx_data: encode('evaluate', args).slice(2),
    consensus_data: { leader_receipt: [{ execution_result: 'SUCCESS' }] },
  };
  const query = { address, transactionId, submitter, envelope };
  const client = {
    getChainId: async () => 61999,
    request: async request => {
      assert.deepEqual(request, { method: 'eth_getTransactionByHash', params: [transactionId] });
      return transaction;
    },
    readContract: async request => {
      assert.equal(request.transactionHashVariant, 'latest-final');
      assert.equal(request.address, address);
      assert.deepEqual(request.args, [envelope.inputHash]);
      return JSON.stringify(decision);
    },
  };
  return { client, transaction, decision, query };
}

test('verifies final execution, calldata and the stored decision independently', async () => {
  const { client, query } = scenario();
  const verified = await readVerifiedSupervisorDecision(client, query);
  assert.equal(verified.status, 'verified');
  assert.equal(verified.verdict, 'undetermined');
  assert.equal(verified.inputHash, envelope.inputHash);
});

test('the reader blocks wrong networks and returns early while finality is pending', async () => {
  const { client, query, transaction } = scenario();
  await assert.rejects(readVerifiedSupervisorDecision({ ...client, getChainId: async () => 4221 }, query), /Studionet/);
  transaction.status = 'ACCEPTED';
  client.readContract = async () => assert.fail('The decision read must wait until finality.');
  assert.equal((await readVerifiedSupervisorDecision(client, query)).status, 'pending');
});

test('rejects receipt substitutions, failed execution and the wrong stored hash', async () => {
  const { client, query, transaction, decision } = scenario();
  transaction.to_address = hex('7', 40);
  await assert.rejects(readVerifiedSupervisorDecision(client, query), /another supervisor/);
  transaction.to_address = address;
  transaction.consensus_data.leader_receipt[0].execution_result = 'ERROR';
  await assert.rejects(readVerifiedSupervisorDecision(client, query), /successful validator consensus/);
  transaction.consensus_data.leader_receipt[0].execution_result = 'SUCCESS';
  const changedArgs = [...args];
  changedArgs[2] = hex('8', 64);
  transaction.tx_data = encode('evaluate', changedArgs);
  await assert.rejects(readVerifiedSupervisorDecision(client, query), /expected supervision input/);
  transaction.tx_data = encode('evaluate', args);
  decision.input_hash = hex('9', 64);
  await assert.rejects(readVerifiedSupervisorDecision(client, query), /recorded decision does not match/);
});

test('rejects an envelope whose input differs from its canonical bytes', async () => {
  const { client, query } = scenario();
  query.envelope = { ...envelope, input: { ...input, demand: 'A substituted agreement.' } };
  await assert.rejects(readVerifiedSupervisorDecision(client, query), /canonical bytes and hash/);
});
