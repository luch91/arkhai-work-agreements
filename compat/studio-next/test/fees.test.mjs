import assert from 'node:assert/strict';
import { test } from 'node:test';
import { feeOptions, quoteOperation, submitQuotedOperation } from '../fees.mjs';
import { verifyStudioNext } from '../network.mjs';

const entry = { leaderTimeunitsAllocation: '20', validatorTimeunitsAllocation: '40', executionBudgetPerRound: '80',
  totalMessageFees: '60', rotationsPerRound: '2' };
const profile = { version: 1, chainId: 61997, measuredAt: '2026-11-20T12:00:00Z', deploy: entry,
  methods: { open_dispute: entry } };
const operation = { kind: 'write', address: `0x${'1'.repeat(40)}`, functionName: 'open_dispute',
  args: ['Review the pinned case.'], payableValue: '4' };

test('uses measured allocations for the primary round and each approved appeal round', () => {
  assert.deepEqual(feeOptions(profile, operation, 2), {
    leaderTimeunitsAllocation: 20n, validatorTimeunitsAllocation: 40n, executionBudgetPerRound: 80n,
    totalMessageFees: 60n, appealRounds: 2n, rotations: [2n, 2n, 2n],
  });
  assert.throws(() => feeOptions({ ...profile, chainId: 61999 }, operation), /Studio-dev/);
  assert.throws(() => feeOptions(profile, { ...operation, functionName: 'resolve' }), /no measured/);
});

test('forwards live fee parameters and payable contract value in different SDK fields', async () => {
  const distribution = { appealRounds: 0n, totalMessageFees: 60n };
  const estimate = { distribution, feeValue: 117n };
  const client = {
    getChainId: async () => 61997,
    estimateTransactionFees: async options => {
      assert.equal(options.totalMessageFees, 60n);
      return estimate;
    },
    writeContract: async request => {
      assert.equal(request.value, 4n);
      assert.deepEqual(request.fees, estimate);
      return 'sent';
    },
    deployContract: async request => {
      assert.equal(request.value, undefined);
      assert.deepEqual(request.fees, estimate);
      return 'deployed';
    },
  };
  const quote = await quoteOperation(client, operation, profile);
  await assert.rejects(submitQuotedOperation(client, operation, quote, {}), /limits are required/);
  await assert.rejects(submitQuotedOperation(client, { ...operation, args: ['Other case.'] }, quote,
    { maxFee: 117n, maxPayableValue: 4n }), /different operation/);
  await assert.rejects(submitQuotedOperation(client, operation, quote, { maxFee: 116n, maxPayableValue: 4n }), /authorised/);
  assert.equal(await submitQuotedOperation(client, operation, quote, { maxFee: 117n, maxPayableValue: 4n }), 'sent');
  const deploy = { kind: 'deploy', code: 'contract source' };
  const deployQuote = await quoteOperation(client, deploy, profile);
  assert.equal(await submitQuotedOperation(client, deploy, deployQuote, { maxFee: 117n, maxPayableValue: 0n }), 'deployed');
});

test('fails closed when the isolated chain or its protocol fee capability is unknown', async () => {
  const simulate = (chain, config) => async (_, options) => {
    const { method } = JSON.parse(options.body);
    const payload = method === 'eth_chainId' ? { result: chain } : config;
    return Response.json({ id: 1, ...payload });
  };
  assert.equal((await verifyStudioNext(simulate('0xf22d', { result: { enabled: false } }))).enabled, false);
  await assert.rejects(verifyStudioNext(simulate('0xf22f', { result: { enabled: true } })), /chain identity/);
  await assert.rejects(verifyStudioNext(simulate('0xf22d', { error: { code: -32601 } })), /sim_getFeeConfig/);
  await assert.rejects(verifyStudioNext(async () => new Response('', { status: 503 })), /HTTP 503/);
});
