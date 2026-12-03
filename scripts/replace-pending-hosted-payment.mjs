import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { keccak256, createPublicClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [journalPath] = process.argv.slice(2);
assert(journalPath && process.argv.length === 3, 'Pass the existing protected payment journal path.');
const journal = JSON.parse(await readFile(journalPath, 'utf8'));
assert(journal.origin === 'http://127.0.0.1:8797' && journal.step === 'arbitrate'
  && /^[a-f0-9-]{36}$/.test(journal.id) && /^0x[a-f0-9]{64}$/.test(journal.hash),
  'Only a journaled hosted arbitration can be replaced.');
const oldHash = journal.hash;
const key = process.env.SEPOLIA_OPERATOR_KEY;
assert(/^0x[a-f0-9]{64}$/i.test(key ?? ''), 'Protected oracle key is required.');
delete process.env.SEPOLIA_OPERATOR_KEY;
const account = privateKeyToAccount(key);
const rpc = createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com',
  { timeout: 15000, retryCount: 1 }) });
const replacementPath = `${journalPath}.replacement.json`;
let plan;
try { plan = JSON.parse(await readFile(replacementPath, 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const old = await rpc.getTransaction({ hash: oldHash }).catch(error => {
  if (plan && error.name === 'TransactionNotFoundError') return null;
  throw error;
});
if (old) {
  assert.equal(old.from.toLowerCase(), account.address.toLowerCase());
  assert.equal(old.to.toLowerCase(), journal.intent.to.toLowerCase());
  assert.equal(old.input, journal.intent.data);
  assert.equal(old.value, 0n);
  assert(old.blockNumber === null, 'Original arbitration is already mined; resume normal verification.');
} else {
  assert.equal(await rpc.getTransactionReceipt({ hash: oldHash }).then(() => true).catch(() => false), false,
    'Original arbitration was mined.');
}
if (!plan) {
  assert(old, 'The original pending transaction is unavailable and has no saved replacement plan.');
  const latest = await rpc.getBlock();
  const priority = old.maxPriorityFeePerGas * 2n + 1n;
  const maxFee = [latest.baseFeePerGas * 3n + priority, old.maxFeePerGas * 2n].reduce((a, b) => a > b ? a : b);
  const gas = old.gas;
  assert(gas * maxFee <= 100000000000000n, 'Replacement exceeds the authorized gas ceiling.');
  plan = { originalHash: oldHash, nonce: old.nonce, gas: gas.toString(),
    maxFeePerGas: maxFee.toString(), maxPriorityFeePerGas: priority.toString() };
}
assert.equal(plan.originalHash, oldHash);
if (old) assert.equal(plan.nonce, old.nonce);
const serialized = await account.signTransaction({ type: 'eip1559', chainId: sepolia.id,
  nonce: plan.nonce, to: journal.intent.to, data: journal.intent.data, value: 0n,
  gas: BigInt(plan.gas), maxFeePerGas: BigInt(plan.maxFeePerGas),
  maxPriorityFeePerGas: BigInt(plan.maxPriorityFeePerGas) });
const replacementHash = keccak256(serialized);
assert(!plan.hash || plan.hash === replacementHash);
if (!plan.hash) await writeFile(replacementPath, JSON.stringify({ ...plan, hash: replacementHash }) + '\n',
  { flag: 'wx', flush: true });
try { await rpc.sendRawTransaction({ serializedTransaction: serialized }); }
catch (error) {
  const known = await rpc.getTransaction({ hash: replacementHash }).catch(() => null);
  if (!known) throw error;
}
const replacement = await rpc.getTransaction({ hash: replacementHash });
assert.equal(replacement.nonce, plan.nonce);
assert.equal(replacement.from.toLowerCase(), account.address.toLowerCase());
assert.equal(replacement.to.toLowerCase(), journal.intent.to.toLowerCase());
assert.equal(replacement.input, journal.intent.data);
assert.equal(replacement.value, 0n);
console.log(JSON.stringify({ originalHash: oldHash, replacementHash, nonce: plan.nonce,
  block: replacement.blockNumber?.toString() ?? null }));
if (!replacement.blockNumber) process.exit(2);
const receipt = await rpc.getTransactionReceipt({ hash: replacementHash });
assert.equal(receipt.status, 'success');
assert.equal(receipt.blockHash, replacement.blockHash);
const root = fileURLToPath(new URL('../', import.meta.url));
const vault = join(process.env.LOCALAPPDATA, 'ArkhaiWorkAgreements-Testnet');
const config = join(vault, 'phase-two-hosted-wrangler.json');
const persist = join(vault, 'phase-two-hosted-worker');
const jobId = `${journal.id}.arbitrate.1`;
const command = `UPDATE jobs SET tx_hash='${replacementHash}', status='pending', next_at=0, last_error=NULL
  WHERE id='${jobId}' AND tx_hash='${oldHash}' AND status IN ('pending','retry');`;
const output = execFileSync(process.execPath, [join(root, 'node_modules/wrangler/bin/wrangler.js'), 'd1',
  'execute', 'arkhai-work-agreements', '--local', '--config', config, '--persist-to', persist,
  '--json', '--command', command], { cwd: root, encoding: 'utf8', timeout: 120000 });
const [result] = JSON.parse(output);
assert(result.success, 'The reserved payment update failed.');
const checkOutput = execFileSync(process.execPath, [join(root, 'node_modules/wrangler/bin/wrangler.js'), 'd1',
  'execute', 'arkhai-work-agreements', '--local', '--config', config, '--persist-to', persist,
  '--json', '--command', `SELECT tx_hash FROM jobs WHERE id='${jobId}'`],
{ cwd: root, encoding: 'utf8', timeout: 120000 });
const [check] = JSON.parse(checkOutput);
assert(check.success && check.results.length === 1 && check.results[0].tx_hash === replacementHash,
  'The reserved payment does not track the mined replacement.');
await writeFile(journalPath, JSON.stringify({ ...journal, hash: replacementHash,
  replacementOf: oldHash, replacementPlan: replacementPath }) + '\n', { flush: true });
console.log(JSON.stringify({ trackedHash: replacementHash, agreementId: journal.id }));
