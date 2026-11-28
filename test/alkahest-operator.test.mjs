import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeAbiParameters, encodeEventTopics, encodeFunctionData, parseAbiParameters } from 'viem';
import { createAlkahestOperator, operatorAddresses } from '../src/alkahest-operator.mjs';
import { contracts, paymentIntent } from '../app/payment.mjs';
import escrow from '../src/abi/alkahest-escrow.json' with { type: 'json' };
import oracle from '../src/abi/alkahest-oracle.json' with { type: 'json' };
import fulfilment from '../src/abi/alkahest-fulfilment.json' with { type: 'json' };
import eas from '../src/abi/alkahest-eas.json' with { type: 'json' };

const payer = '0x1111111111111111111111111111111111111111';
const fulfiller = '0x2222222222222222222222222222222222222222';
const arbiter = '0x3333333333333333333333333333333333333333';
const uid = `0x${'a'.repeat(64)}`;
const schema = `0x${'b'.repeat(64)}`;
const hash = `0x${'c'.repeat(64)}`;
const token = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';
const expiry = 4102444800n;
const event = (issuer, address = contracts.eas) => ({ address,
  topics: encodeEventTopics({ abi: eas.abi, eventName: 'Attested', args: { recipient: payer, attester: issuer, schemaUID: schema } }),
  data: uid });

test('operator preserves pinned deployment registry and exact calldata for every write', async () => {
  assert.equal(operatorAddresses.erc20EscrowObligation, contracts.escrow);
  assert.equal(operatorAddresses.trustedOracleArbiter, contracts.oracle);
  assert.equal(operatorAddresses.stringObligation, contracts.fulfilment);
  const requests = [];
  const client = createAlkahestOperator({ async writeContract(request) { requests.push(request); return hash; } }, {
    async waitForTransactionReceipt() { return { status: 'success', logs: [event(requests.at(-1).address)] }; },
  });
  await client.approve({ address: token, value: 1000000n });
  const demand = client.encodeDemand({ oracle: arbiter, data: '0x1234' });
  assert.equal(demand, encodeAbiParameters(parseAbiParameters('(address oracle,bytes data)'), [{ oracle: arbiter, data: '0x1234' }]));
  assert.equal((await client.fund({ address: token, value: 1000000n }, { arbiter, demand }, expiry)).attested.uid, uid);
  assert.equal((await client.fulfil('Accepted delivery', uid)).attested.uid, uid);
  await client.requestArbitration(uid, arbiter, demand);
  await client.arbitrate(uid, '0x1234', true);
  await client.collect(uid, schema);
  const independent = [
    [escrow.abi, 'doObligation', [{ arbiter, demand, token, amount: 1000000n }, expiry]],
    [fulfilment.abi, 'doObligation', [{ item: 'Accepted delivery', schema: `0x${'0'.repeat(64)}` }, uid]],
    [oracle.abi, 'requestArbitration', [uid, arbiter, demand]],
    [oracle.abi, 'arbitrate', [uid, '0x1234', true]],
    [escrow.abi, 'collectEscrow', [uid, schema]],
  ];
  for (const [index, [abi, functionName, args]] of independent.entries()) {
    assert.equal(encodeFunctionData(requests[index + 1]), encodeFunctionData({ abi, functionName, args }));
  }
  const agreement = { payer, fulfiller, oracle: arbiter, state: 'token_approved',
    version: { canonical: 'Accepted terms', terms: { expiry: new Date(Number(expiry) * 1000).toISOString(), disputeProcedure: 'Counsel' } } };
  const hosted = paymentIntent(agreement, payer, 'fund');
  const operatorDemand = client.encodeDemand({ oracle: arbiter,
    data: encodeAbiParameters(parseAbiParameters('(string arbitrationProvider,string arbitrationModel,string arbitrationPrompt,string demand)'),
      [{ arbitrationProvider: 'genlayer', arbitrationModel: 'CounselSupervisor/counsel-1', arbitrationPrompt: 'Counsel', demand: 'Accepted terms' }]) });
  const encoded = encodeFunctionData({ abi: escrow.abi, functionName: 'doObligation',
    args: [{ arbiter: contracts.oracle, demand: operatorDemand, token, amount: 1000000n }, expiry] });
  assert.equal(hosted.data, encoded);
});

test('operator refuses reverted, ambiguous or substituted attestation events', async () => {
  for (const receipt of [{ status: 'reverted', logs: [] }, { status: 'success', logs: [] },
    { status: 'success', logs: [event(contracts.escrow), event(contracts.escrow)] },
    { status: 'success', logs: [event(contracts.escrow, payer)] },
    { status: 'success', logs: [event(contracts.fulfilment)] }]) {
    const client = createAlkahestOperator({ writeContract: async () => hash }, { waitForTransactionReceipt: async () => receipt });
    await assert.rejects(client.fund({ address: token, value: 1000000n }, { arbiter, demand: '0x' }, expiry));
  }
});

test('operator attestation reads preserve schema, UID and issuer checks', async () => {
  const data = encodeAbiParameters(parseAbiParameters('(address arbiter,bytes demand,address token,uint256 amount)'),
    [{ arbiter, demand: '0x', token, amount: 1000000n }]);
  let record = { uid, schema, attester: contracts.escrow, recipient: payer, data };
  const client = createAlkahestOperator({}, { readContract: async request => request.functionName === 'ATTESTATION_SCHEMA' ? schema : record });
  assert.equal((await client.getEscrow(uid)).data.amount, 1000000n);
  for (const modified of [{ ...record, uid: schema }, { ...record, schema: uid }, { ...record, attester: payer }]) {
    const original = record; record = modified;
    await assert.rejects(client.getEscrow(uid));
    record = original;
  }
});
