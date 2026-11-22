import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contractAddresses, makeClient } from 'alkahest-ts';
import { createWalletClient, custom } from 'viem';
import { sepolia } from 'viem/chains';
import { capSettlementWrite } from '../src/sepolia-wallet.mjs';

test('Alkahest preserves the gas cap and records a submission before returning it', async () => {
  const sent = [];
  const saved = [];
  const hash = `0x${'a'.repeat(64)}`;
  const wallet = createWalletClient({
    account: '0x0000000000000000000000000000000000000001',
    chain: sepolia,
    transport: custom({ request() { throw new Error('Unexpected network call'); } }),
  }).extend(() => ({
    async writeContract(request) {
      sent.push(request);
      return hash;
    },
  }));
  const reader = {
    async estimateContractGas() { return 10n; },
    async estimateFeesPerGas() { return { maxFeePerGas: 5n, maxPriorityFeePerGas: 1n }; },
  };
  const token = { address: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238', value: 1_000_000n };
  const make = maxFee => makeClient(
    capSettlementWrite(wallet, reader, maxFee, async id => { saved.push(id); }),
    contractAddresses['Ethereum Sepolia'],
  );

  await assert.rejects(make(59n).erc20.util.approve(token, 'escrow'), /exceeds the confirmed/);
  assert.equal(sent.length, 0);

  const approved = make(60n);
  assert.equal(await approved.erc20.util.approve(token, 'escrow'), hash);
  assert.equal(sent[0].gas, 12n);
  assert.equal(sent[0].maxFeePerGas, 5n);
  assert.deepEqual(saved, [hash]);
  await assert.rejects(approved.erc20.util.approve(token, 'escrow'), /one reserved write/);
});
