import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, http, keccak256 } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';

const FULFILLER = '0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wrangler = join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const [journalPath] = process.argv.slice(2);
assert(journalPath, 'Provide the recovery journal path.');
const journal = JSON.parse(await readFile(journalPath, 'utf8'));
const account = privateKeyToAccount(process.env.SEPOLIA_OPERATOR_KEY);
assert.equal(account.address.toLowerCase(), FULFILLER, 'Recovery signer does not match the accepted fulfiller.');
const client = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL,
  { timeout: 15_000, retryCount: 0 }) });
assert.equal(await client.getChainId(), sepolia.id, 'Recovery RPC is not Sepolia.');
const nonce = await client.getTransactionCount({ address: account.address, blockTag: 'pending' });
const intent = journal.intent;
const serializedTransaction = await account.signTransaction({ type: 'eip1559', chainId: sepolia.id, nonce,
  to: intent.to, data: intent.data, value: 0n, gas: BigInt(intent.gas),
  maxFeePerGas: BigInt(intent.maxFeePerGas), maxPriorityFeePerGas: BigInt(intent.maxPriorityFeePerGas) });
assert.equal(keccak256(serializedTransaction), journal.hash, 'Current nonce does not reproduce the journaled transaction hash.');
assert.equal(await client.sendRawTransaction({ serializedTransaction }), journal.hash, 'RPC returned a different hash.');
const sql = `UPDATE jobs SET tx_hash='${journal.hash}' WHERE id='${journal.jobId}'
  AND tx_hash IS NULL AND status='pending'; SELECT changes() AS tracked;`;
const output = execFileSync(process.execPath, [wrangler, 'd1', 'execute', 'arkhai-work-agreements',
  '--remote', '--json', '--command', sql], { cwd: root, encoding: 'utf8' });
const tracked = JSON.parse(output).flatMap(result => result.results ?? []).find(row => 'tracked' in row);
assert.equal(tracked?.tracked, 1, 'The original transaction hash was not attached to its reservation.');
console.log(JSON.stringify({ signer: FULFILLER, transactionHash: journal.hash, jobId: journal.jobId }));
