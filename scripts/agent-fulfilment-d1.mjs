import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, http, keccak256 } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { changeAgreement } from '../app/domain.mjs';
import { paymentIntent, quotePayment, verifyPayment } from '../app/payment.mjs';
import { requestHash } from '../app/store.mjs';

const ID = '6f61265a-56d1-4988-942b-ce976c56cba0';
const FULFILLER = '0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09';
const DATABASE = 'arkhai-work-agreements';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wrangler = join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');

function execute(sql) {
  const output = execFileSync(process.execPath, [wrangler, 'd1', 'execute', DATABASE, '--remote', '--json', '--command', sql],
    { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return JSON.parse(output);
}

function rows(sql) {
  return execute(sql).flatMap(result => result.results ?? []);
}

function literal(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function insertEvent(state, actor, action, key, digest, now) {
  return `INSERT INTO agreement_events
    (agreement_id, revision, actor, action, request_key, request_hash, created_at, snapshot)
    SELECT ${literal(state.id)}, ${state.revision}, ${literal(actor)}, ${literal(action)}, ${literal(key)},
      ${literal(digest)}, ${literal(now)}, ${literal(JSON.stringify(state))}
    WHERE (SELECT revision FROM agreement_heads WHERE id = ${literal(state.id)}) = ${state.revision - 1};`;
}

async function main() {
  const [recordPath, journalPath] = process.argv.slice(2);
  assert(recordPath && journalPath, 'Usage: agent-fulfilment-d1.mjs <record.json> <journal.json>');
  const key = process.env.SEPOLIA_OPERATOR_KEY;
  assert(/^0x[\da-f]{64}$/i.test(key ?? ''), 'The DPAPI fulfiller credential is unavailable.');
  const account = privateKeyToAccount(key);
  const actor = account.address.toLowerCase();
  assert.equal(actor, FULFILLER, 'Vault signer does not match the accepted fulfiller.');
  const record = JSON.parse(await readFile(recordPath, 'utf8'));
  assert(typeof record.statement === 'string' && Array.isArray(record.deliverables), 'Invalid fulfilment record.');

  const head = rows(`SELECT e.snapshot FROM agreement_heads h JOIN agreement_events e
    ON e.agreement_id=h.id AND e.revision=h.revision WHERE h.id=${literal(ID)}`)[0];
  assert(head, 'The pilot agreement was not found.');
  let agreement = JSON.parse(head.snapshot);
  assert.equal(agreement.fulfiller, actor, 'Persisted fulfiller does not match the signer.');
  assert.equal(agreement.state, 'funded', 'The pilot is not ready for fulfilment submission.');

  const now = new Date().toISOString();
  const fulfilled = await changeAgreement(agreement, actor, 'fulfil', record, {
    origin: 'https://arkhai-work-agreements.uhlor-metreome.workers.dev', now,
  });
  const intent = paymentIntent(fulfilled, actor, 'fulfilment');
  const quoted = await quotePayment({
    SEPOLIA_RPC_URL: process.env.SEPOLIA_RPC_URL || 'https://ethereum-sepolia-rpc.publicnode.com',
    SEPOLIA_MAX_GAS_WEI: process.env.SEPOLIA_MAX_GAS_WEI,
  }, fulfilled, intent);
  const reserved = { ...fulfilled, revision: fulfilled.revision + 1, queuedJob: {
    id: `${ID}.fulfilment.1`, kind: 'payment:fulfilment', intent: quoted,
  } };
  const fulfilKey = `agent-fulfil-${ID}`;
  const reserveKey = `agent-reserve-fulfilment-${ID}`;
  const sql = `${insertEvent(fulfilled, actor, 'fulfil', fulfilKey, requestHash(`${ID}/fulfil`, record), now)}
    ${insertEvent(reserved, actor, 'reserved:fulfilment', reserveKey,
      requestHash(`${ID}/payment/fulfilment`, {}), now)}`;
  execute(sql);
  const stored = rows(`SELECT revision FROM agreement_heads WHERE id=${literal(ID)}`)[0];
  assert.equal(stored?.revision, reserved.revision, 'The atomic fulfilment reservation did not persist both revisions.');
  agreement = fulfilled;

  const client = createPublicClient({ chain: sepolia, transport: http(
    process.env.SEPOLIA_RPC_URL || 'https://ethereum-sepolia-rpc.publicnode.com', { retryCount: 0, timeout: 12_000 }) });
  assert.equal(await client.getChainId(), sepolia.id, 'RPC is not Sepolia.');
  const cap = BigInt(process.env.SEPOLIA_MAX_GAS_WEI);
  assert(await client.getBalance({ address: account.address }) >= cap, 'Fulfiller gas balance is below the authorised ceiling.');
  const nonce = await client.getTransactionCount({ address: account.address, blockTag: 'pending' });
  const serializedTransaction = await account.signTransaction({ type: 'eip1559', chainId: sepolia.id, nonce,
    to: quoted.to, data: quoted.data, value: 0n, gas: BigInt(quoted.gas),
    maxFeePerGas: BigInt(quoted.maxFeePerGas), maxPriorityFeePerGas: BigInt(quoted.maxPriorityFeePerGas) });
  const hash = keccak256(serializedTransaction);
  await writeFile(journalPath, JSON.stringify({ id: ID, jobId: reserved.queuedJob.id, hash, intent: quoted }) + '\n',
    { flag: 'wx', mode: 0o600, flush: true });
  assert.equal(await client.sendRawTransaction({ serializedTransaction }), hash, 'RPC returned a different transaction hash.');
  execute(`UPDATE jobs SET tx_hash=${literal(hash)} WHERE id=${literal(reserved.queuedJob.id)}
    AND tx_hash IS NULL AND status='pending'; SELECT changes() AS tracked;`);
  console.log(JSON.stringify({ signer: actor, fulfilmentHash: fulfilled.fulfilment.hash,
    jobId: reserved.queuedJob.id, transactionHash: hash }));

  const independent = await verifyPayment({ SEPOLIA_RPC_URL: process.env.SEPOLIA_VERIFY_RPC_URL ||
    'https://ethereum-sepolia-rpc.publicnode.com' }, agreement, quoted, hash);
  if (independent) console.log(JSON.stringify({ independent }));
}

main().catch(error => {
  console.error(error?.message ?? 'Direct fulfilment operation failed.');
  process.exitCode = 1;
});
