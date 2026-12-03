import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, http, toHex } from 'viem';
import { sepolia } from 'viem/chains';

const [journalPath] = process.argv.slice(2);
assert(journalPath && process.argv.length === 3, 'Pass the protected hosted arbitration journal path.');
const vault = join(process.env.LOCALAPPDATA, 'ArkhaiWorkAgreements-Testnet');
assert(journalPath.toLowerCase().startsWith((vault + '\\').toLowerCase()), 'Journal must be in the protected vault.');
const journal = JSON.parse(await readFile(journalPath, 'utf8'));
const plan = JSON.parse(await readFile(journal.replacementPlan, 'utf8'));
assert(journal.origin === 'http://127.0.0.1:8797' && journal.step === 'arbitrate'
  && journal.replacementOf === plan.originalHash && journal.hash === plan.hash,
  'Journal and replacement plan differ.');
const client = createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com',
  { timeout: 15000, retryCount: 1 }) });
const [tx, receipt] = await Promise.all([client.getTransaction({ hash: journal.hash }),
  client.getTransactionReceipt({ hash: journal.hash })]);
assert.equal(receipt.status, 'success');
assert.equal(tx.blockHash, receipt.blockHash);
assert.equal(tx.to.toLowerCase(), journal.intent.to.toLowerCase());
assert.equal(tx.from.toLowerCase(), journal.intent.from.toLowerCase());
assert.equal(tx.input, journal.intent.data);
assert.equal(tx.value, 0n);
assert.equal(tx.nonce, plan.nonce);
assert.equal(tx.gas, BigInt(plan.gas));
assert.equal(tx.maxFeePerGas, BigInt(plan.maxFeePerGas));
assert.equal(tx.maxPriorityFeePerGas, BigInt(plan.maxPriorityFeePerGas));
assert(tx.gas * tx.maxFeePerGas <= 100000000000000n, 'Replacement exceeds the authorized gas ceiling.');
const root = fileURLToPath(new URL('../', import.meta.url));
const wrangler = join(root, 'node_modules/wrangler/bin/wrangler.js');
const config = join(vault, 'phase-two-hosted-wrangler.json');
const persist = join(vault, 'phase-two-hosted-worker');
const execute = command => JSON.parse(execFileSync(process.execPath, [wrangler, 'd1', 'execute',
  'arkhai-work-agreements', '--local', '--config', config, '--persist-to', persist,
  '--json', '--command', command], { cwd: root, encoding: 'utf8', timeout: 120000 }))[0];
const jobId = `${journal.id}.arbitrate.1`;
const row = execute(`SELECT status,tx_hash,intent,last_error FROM jobs WHERE id='${jobId}'`).results?.[0];
assert(row && row.tx_hash === journal.hash, 'The reserved job does not track the replacement.');
assert(['blocked', 'pending', 'retry', 'verified'].includes(row.status), 'The arbitration job is not recoverable.');
assert(row.status !== 'blocked' || row.last_error === 'The signed transaction exceeded its quoted gas limits.',
  'The blocked job has an unrelated failure.');
const original = JSON.parse(row.intent);
for (const field of ['from', 'to', 'data', 'chainId', 'value', 'step']) {
  assert.equal(original[field], journal.intent[field], `Reserved ${field} changed.`);
}
const revised = { ...original, gas: toHex(tx.gas), maxFeePerGas: toHex(tx.maxFeePerGas),
  maxPriorityFeePerGas: toHex(tx.maxPriorityFeePerGas) };
const quote = JSON.stringify(revised).replaceAll("'", "''");
if (row.status !== 'verified') execute(`UPDATE jobs SET intent='${quote}', status='pending', last_error=NULL, next_at=0
  WHERE id='${jobId}' AND tx_hash='${journal.hash}' AND status IN ('blocked','pending','retry')`);
const checked = execute(`SELECT status,tx_hash,intent FROM jobs WHERE id='${jobId}'`).results?.[0];
assert(checked && checked.tx_hash === journal.hash && ['pending', 'verified'].includes(checked.status)
  && JSON.stringify(JSON.parse(checked.intent)) === JSON.stringify(revised), 'Replacement quote was not recorded.');
await writeFile(journalPath, JSON.stringify({ ...journal, intent: revised }) + '\n', { flush: true });
console.log(JSON.stringify({ agreementId: journal.id, transactionHash: journal.hash,
  originalHash: plan.originalHash, block: tx.blockNumber.toString(), gasCeiling: '100000000000000' }));
