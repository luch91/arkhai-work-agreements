import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { createClient } from 'genlayer-js';
import { studioDevnet } from 'genlayer-js/chains';
import { verifyStudioNext } from './network.mjs';
import { readAdjudication } from './read-adjudication.mjs';
import { sha256 } from '../../src/evidence.mjs';

try {
  const record = JSON.parse(await readFile(new URL('./evidence/finalized-run.json', import.meta.url), 'utf8'));
  await verifyStudioNext();
  const client = createClient({ chain: studioDevnet });
  if (record.chainId !== 61997 || await client.getChainId() !== record.chainId) throw new Error('Wrong evidence chain.');

  for (const expected of record.transactions) {
    const receipt = await client.getTransaction({ hash: expected.hash });
    const recipient = receipt.to_address ?? receipt.recipient;
    if (receipt.hash !== expected.hash || recipient?.toLowerCase() !== expected.address.toLowerCase()
        || receipt.statusName !== 'FINALIZED' || receipt.txExecutionResultName !== expected.execution
        || BigInt(receipt.fees.deposit) !== BigInt(expected.feeDeposit)
        || BigInt(receipt.fees.userValue) !== BigInt(expected.payableValue)
        || BigInt(receipt.fees.consumed.executionConsumed) !== BigInt(expected.executionConsumed)
        || BigInt(receipt.fees.consumed.messageFeesConsumed) !== BigInt(expected.messageFeesConsumed)
        || (expected.messages && !isDeepStrictEqual(receipt.messages, expected.messages))) {
      throw new Error(`Finalized receipt did not match the recorded evidence for ${expected.id}.`);
    }
    console.log(`${expected.id}: ${receipt.statusName} / ${receipt.txExecutionResultName}`);
  }
  const supervisor = record.transactions.find(transaction => transaction.id === 'counsel').address;
  for (const expected of record.decisions) {
    if (!record.transactions.some(transaction => transaction.id === expected.id && transaction.hash === expected.transactionId)) {
      throw new Error(`The evidence has no matching transaction for ${expected.id}.`);
    }
    const raw = await client.readContract({ address: supervisor, functionName: 'get_decision',
      args: [expected.inputHash], transactionHashVariant: 'latest-final' });
    const { id, inputHash, transactionId, ...decision } = expected;
    if (!isDeepStrictEqual(JSON.parse(raw), decision)) throw new Error(`Finalized decision did not match ${id}.`);
    console.log(`${id}: verified stored verdict ${decision.verdict}`);
  }
  const deficient = JSON.parse(await readFile(new URL('./evidence/deficient-fix.json', import.meta.url), 'utf8'));
  const proof = await readAdjudication(client, deficient);
  const report = new URL(proof.input.evidenceReferences[0]).searchParams.get('report');
  if (deficient.address !== supervisor || deficient.signer !== record.signer
      || sha256(report).slice(2) !== deficient.reportSha256 || !isDeepStrictEqual(JSON.parse(report), deficient.fixture)
      || proof.inputHash !== deficient.inputHash || !isDeepStrictEqual(proof.decision, deficient.decision)
      || BigInt(proof.receipt.fees.deposit) !== BigInt(deficient.fees.deposit)
      || BigInt(proof.receipt.fees.userValue) !== 0n) {
    throw new Error('The deficient-fix proof does not match the finalized decision, evidence or fees.');
  }
  console.log(`deficient-fix: ${proof.receipt.statusName} / ${proof.decision.verdict}`);
} catch (error) {
  console.error(error.shortMessage ?? error.message);
  process.exitCode = 1;
}
