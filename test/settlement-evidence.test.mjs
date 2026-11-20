import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyCollectionReceipt } from '../src/settlement-evidence.mjs';

const hex = (digit, length) => `0x${digit.repeat(length)}`;
const topic = address => `0x${address.slice(2).padStart(64, '0')}`;
const expected = {
  txHash: hex('1', 64),
  escrowContract: hex('2', 40),
  escrowUid: hex('3', 64),
  fulfilmentUid: hex('4', 64),
  token: hex('5', 40),
  beneficiary: hex('6', 40),
  amount: 1_000_000n,
};
const observation = {
  chainId: 11155111,
  receipt: {
    status: '0x1',
    transactionHash: expected.txHash,
    blockNumber: '0x100',
    blockHash: hex('7', 64),
    logs: [{
      address: expected.escrowContract,
      topics: ['0xf96e77bc177ae8e2ff25185e7c6d85f8ba97c8bdd9d46933aac70a7a33edf6c0',
        expected.escrowUid, expected.fulfilmentUid, topic(expected.beneficiary)],
      data: '0x',
    }, {
      address: expected.token,
      topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
        topic(expected.escrowContract), topic(expected.beneficiary)],
      data: `0x${expected.amount.toString(16).padStart(64, '0')}`,
    }],
  },
  finalizedBlock: { number: '0x101' },
  canonicalBlock: { number: '0x100', hash: hex('7', 64) },
};

test('verifies final Sepolia collection only with its bound token transfer', () => {
  const verified = verifyCollectionReceipt(expected, observation);
  assert.equal(verified.amount, '1000000');
  assert.equal(verified.blockNumber, '256');
  assert.equal(verified.fulfilmentUid, expected.fulfilmentUid);
});

test('rejects unrelated receipts, unfinalized blocks and reorged blocks', () => {
  assert.throws(() => verifyCollectionReceipt(expected, { ...observation, chainId: 1 }), /Sepolia/);
  assert.throws(() => verifyCollectionReceipt({ ...expected, txHash: hex('8', 64) }, observation), /successful receipt/);
  assert.throws(() => verifyCollectionReceipt(expected, {
    ...observation, finalizedBlock: { number: '0xff' },
  }), /pending finality/);
  assert.throws(() => verifyCollectionReceipt(expected, {
    ...observation, canonicalBlock: { ...observation.canonicalBlock, hash: hex('8', 64) },
  }), /canonical chain/);
});

test('rejects receipt replay and altered token amount or recipient', () => {
  assert.throws(() => verifyCollectionReceipt({ ...expected, fulfilmentUid: hex('8', 64) }, observation), /escrow and fulfilment/);
  assert.throws(() => verifyCollectionReceipt({ ...expected, amount: 1n }, observation), /exact amount/);
  const redirected = structuredClone(observation);
  redirected.receipt.logs[1].topics[2] = topic(hex('8', 40));
  assert.throws(() => verifyCollectionReceipt(expected, redirected), /beneficiary/);
});
