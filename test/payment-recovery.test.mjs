import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeAbiParameters, encodeEventTopics, parseAbi } from 'viem';
import { PAYMENT_CHAIN, USDC } from '../app/domain.mjs';
import { contracts, paymentIntent, verifyPayment } from '../app/payment.mjs';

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
