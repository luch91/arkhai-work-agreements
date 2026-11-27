import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeFunctionData, encodeAbiParameters, encodeEventTopics, parseAbi } from 'viem';
import { disputeEvidenceBinding, PAYMENT_CHAIN, USDC } from '../app/domain.mjs';
import { contracts, paymentIntent, verifyPayment } from '../app/payment.mjs';
import { rejectionArbiters, rejectionClaim, rejectionEscrowDemand } from '../app/rejection-escrow.mjs';

const hash = digit => `0x${digit.repeat(64)}`;
const payer = '0x0000000000000000000000000000000000000001';
const beneficiary = '0x0000000000000000000000000000000000000002';
const oracle = '0x0000000000000000000000000000000000000003';
const expiry = 1_794_000_000n;
const escrowUid = hash('a');
const transactionHash = hash('b');
const abi = parseAbi([
  'event Revoked(address indexed recipient,address indexed attester,bytes32 uid,bytes32 indexed schemaUID)',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
  'event EscrowCollected(bytes32 indexed escrow,bytes32 indexed fulfillment,address indexed fulfiller)',
  'function collectEscrow(bytes32,bytes32) returns (bool)',
]);

function refundFixture(overrides = {}) {
  const agreement = {
    payer, fulfiller: beneficiary, oracle, state: 'refund_ready', escrow: { uid: escrowUid },
    version: { canonical: 'Accepted terms', terms: { expiry: new Date(Number(expiry) * 1000).toISOString(),
      disputeProcedure: 'Refer to Counsel.' } },
  };
  const intent = { ...paymentIntent(agreement, payer, 'refund'), gas: '0x10000', maxFeePerGas: '0x100' };
  const block = { number: 9n, timestamp: overrides.timestamp ?? expiry, hash: hash('c') };
  const client = {
    getChainId: async () => overrides.chainId ?? PAYMENT_CHAIN,
    getBlock: async ({ blockTag }) => blockTag === 'finalized' ? { number: overrides.finalized ?? block.number } : block,
    getTransactionReceipt: async () => ({
      status: 'success', blockHash: block.hash, blockNumber: block.number,
      logs: [
        { address: contracts.eas, topics: encodeEventTopics({ abi, eventName: 'Revoked',
          args: { recipient: payer, attester: contracts.escrow, schemaUID: hash('d') } }),
        data: encodeAbiParameters([{ type: 'bytes32' }], [overrides.uid ?? escrowUid]) },
        { address: USDC, topics: encodeEventTopics({ abi, eventName: 'Transfer',
          args: { from: contracts.escrow, to: overrides.recipient ?? payer } }),
        data: encodeAbiParameters([{ type: 'uint256' }], [overrides.amount ?? 1_000_000n]) },
      ],
    }),
    getTransaction: async () => ({ hash: transactionHash, to: overrides.contract ?? intent.to,
      from: payer, input: overrides.input ?? intent.data, value: 0n, gas: 65_536n, maxFeePerGas: 256n }),
    readContract: async () => ({ revocationTime: overrides.revokedAt ?? expiry, expirationTime: expiry }),
  };
  return verifyPayment({}, agreement, intent, transactionHash, client);
}

test('refund verifier requires finality, exact payer transfer and expiry revocation', async () => {
  assert.equal(await refundFixture({ finalized: 8n }), null);
  assert.deepEqual(await refundFixture(), {
    hash: transactionHash, chainId: PAYMENT_CHAIN, block: '9', blockHash: hash('c'), step: 'refund',
    escrowUid, amount: '1000000', token: USDC, beneficiary: payer,
  });
});

test('refund verifier rejects mismatched chain, contract, UID, recipient, amount and expiry', async () => {
  for (const [override, message] of [
    [{ chainId: 1 }, /not Sepolia/],
    [{ contract: beneficiary }, /reserved intent/],
    [{ input: '0x1234' }, /reserved intent/],
    [{ uid: hash('e') }, /matching Revoked/],
    [{ recipient: beneficiary }, /matching Transfer/],
    [{ amount: 999_999n }, /matching Transfer/],
    [{ timestamp: expiry - 1n }, /did not follow escrow expiry/],
    [{ revokedAt: 0n }, /did not follow escrow expiry/],
  ]) await assert.rejects(refundFixture(override), message);
});

function rejectedAgreement() {
  const agreement = { id: 'rejection-fixture', payer, fulfiller: beneficiary, oracle, state: 'refund_ready',
    escrow: { uid: escrowUid }, fulfilment: { uid: hash('1') },
    version: { hash: hash('2'), terms: { expiry: new Date(Number(expiry) * 1000).toISOString(), settlementMode: 'rejection-refund' } },
    dispute: { frozen: { hash: hash('3') } },
    decision: { outcome: 'NOT_FULFILLED', chainId: 61997, evidenceHash: hash('3'), inputHash: hash('4'), txHash: hash('5') } };
  agreement.decision.binding = disputeEvidenceBinding(agreement);
  return agreement;
}

test('rejection refund requires the selected mode, matching decision, payer claim and final oracle authorisation', () => {
  const agreement = rejectedAgreement();
  assert.equal(JSON.parse(rejectionClaim(agreement)).fulfilmentUid, agreement.fulfilment.uid);
  assert.equal(rejectionEscrowDemand(agreement, contracts).arbiter, rejectionArbiters.any);
  assert.notEqual(rejectionEscrowDemand(agreement, contracts).release, rejectionEscrowDemand(agreement, contracts).refund);
  assert.equal(paymentIntent(agreement, payer, 'refund-claim').to, contracts.fulfilment);
  assert.throws(() => paymentIntent(agreement, beneficiary, 'refund-claim'), /payer wallet/);
  assert.throws(() => paymentIntent(agreement, oracle, 'arbitrate'), /current agreement state/);
  for (const change of [{ outcome: 'FULFILLED' }, { outcome: 'INDETERMINATE' }, { chainId: 1 },
    { evidenceHash: hash('6') }, { inputHash: null }]) {
    const stale = { ...agreement, decision: { ...agreement.decision, ...change } };
    assert.throws(() => paymentIntent(stale, payer, 'refund-claim'), /verified rejection/);
  }
  const legacy = { ...agreement, version: { ...agreement.version, terms: { ...agreement.version.terms, settlementMode: undefined } } };
  assert.throws(() => paymentIntent(legacy, payer, 'refund-claim'));
  assert.throws(() => paymentIntent({ ...agreement, escrow: { uid: hash('8') } }, payer, 'refund-claim'), /verified rejection/);
  const claimed = { ...agreement, state: 'refund_claimed', refundClaim: { uid: hash('6'), decisionHash: agreement.decision.txHash } };
  assert.throws(() => paymentIntent(claimed, payer, 'authorise-refund'), /oracle wallet/);
  assert.equal(paymentIntent(claimed, oracle, 'authorise-refund').to, contracts.oracle);
  const authorised = { ...claimed, state: 'refund_authorised' };
  assert.throws(() => paymentIntent(authorised, payer, 'refund-on-rejection'), /final oracle authorisation/);
  authorised.paymentReceipts = { 'authorise-refund': { hash: hash('7'), claimUid: claimed.refundClaim.uid, decisionHash: agreement.decision.txHash } };
  const intent = paymentIntent(authorised, payer, 'refund-on-rejection');
  assert.deepEqual(decodeFunctionData({ abi, data: intent.data }).args, [escrowUid, claimed.refundClaim.uid]);
  assert.throws(() => paymentIntent({ ...authorised, state: 'refunded' }, payer, 'refund-on-rejection'), /current agreement state/);
});

test('rejection refund receipt must use the bound claim, exact payer transfer and pre-expiry revocation', async () => {
  const agreement = rejectedAgreement();
  const claim = hash('6');
  agreement.state = 'refund_authorised';
  agreement.refundClaim = { uid: claim, decisionHash: agreement.decision.txHash };
  agreement.paymentReceipts = { 'authorise-refund': { hash: hash('7'), claimUid: claim, decisionHash: agreement.decision.txHash } };
  const intent = { ...paymentIntent(agreement, payer, 'refund-on-rejection'), gas: '0x10000', maxFeePerGas: '0x100' };
  const block = { number: 9n, timestamp: expiry - 1n, hash: hash('c') };
  const event = (address, eventName, args, data = '0x') => ({ address,
    topics: encodeEventTopics({ abi, eventName, args }), data });
  const verify = ({ fulfilment = claim, recipient = payer, amount = 1_000_000n, revokedAt = block.timestamp, finalized = block.number } = {}) => {
    const logs = [
      event(contracts.escrow, 'EscrowCollected', { escrow: escrowUid, fulfillment: fulfilment, fulfiller: recipient }),
      event(contracts.eas, 'Revoked', { recipient: payer, attester: contracts.escrow, schemaUID: hash('d') },
        encodeAbiParameters([{ type: 'bytes32' }], [escrowUid])),
      event(USDC, 'Transfer', { from: contracts.escrow, to: recipient }, encodeAbiParameters([{ type: 'uint256' }], [amount])),
    ];
    return verifyPayment({}, agreement, intent, transactionHash, {
      getChainId: async () => PAYMENT_CHAIN,
      getBlock: async ({ blockTag }) => blockTag === 'finalized' ? { number: finalized } : block,
      getTransactionReceipt: async () => ({ transactionHash, status: 'success', blockHash: block.hash, blockNumber: block.number, logs }),
      getTransaction: async () => ({ hash: transactionHash, to: intent.to, from: payer, input: intent.data, value: 0n, gas: 65_536n, maxFeePerGas: 256n }),
      readContract: async () => ({ revocationTime: revokedAt, expirationTime: expiry }),
    });
  };
  assert.equal(await verify({ finalized: 8n }), null);
  const receipt = await verify();
  assert.equal(receipt.decisionHash, agreement.decision.txHash);
  assert.equal(receipt.beneficiary, payer);
  assert.equal(receipt.amount, '1000000');
  for (const [change, reason] of [[{ fulfilment: hash('1') }, /exact escrow/], [{ recipient: beneficiary }, /exact escrow/],
    [{ amount: 999_999n }, /exact amount/], [{ revokedAt: expiry }, /before escrow expiry/]]) {
    await assert.rejects(verify(change), reason);
  }
});
