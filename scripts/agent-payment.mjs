import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createPublicClient, http, keccak256, parseAbi } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { AMOUNT, USDC } from '../app/domain.mjs';
import { paymentIntent, verifyPayment } from '../app/payment.mjs';

const [origin, id, step, journalPath] = process.argv.slice(2);
const steps = {
  approve: ['payer', 'token_approved'], fund: ['payer', 'funded'], fulfilment: ['fulfiller', 'under_review'],
  arbitrate: ['oracle', 'arbitrated'], collect: ['fulfiller', 'settled'],
  refund: ['payer', 'refunded'],
  'refund-claim': ['payer', 'refund_claimed'], 'authorise-refund': ['oracle', 'refund_authorised'],
  'refund-on-rejection': ['payer', 'refunded'],
};
assert(origin && /^[\da-f-]{36}$/i.test(id) && Object.hasOwn(steps, step) && journalPath,
  'Usage: agent-payment.mjs <origin> <agreement-id> <payment-step> <journal-path>');
const [role, expectedState] = steps[step];
const url = new URL(origin);
assert(url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)),
  'Use the trusted HTTPS workspace origin or a local Wrangler endpoint.');
const key = process.env.SEPOLIA_OPERATOR_KEY;
assert(/^0x[\da-f]{64}$/i.test(key ?? ''), 'The protected Sepolia credential is unavailable.');
const account = privateKeyToAccount(key);
const actor = account.address.toLowerCase();
const rpc = process.env.SEPOLIA_RPC_URL || 'https://rpc.sepolia.ethpandaops.io';
const verifierRpc = process.env.SEPOLIA_VERIFY_RPC_URL || 'https://sepolia.gateway.tenderly.co';
const client = createPublicClient({ chain: sepolia, transport: http(rpc, { retryCount: 0, timeout: 15_000 }) });
assert.equal(await client.getChainId(), sepolia.id, 'RPC must identify as Sepolia.');

let token;
async function api(route, input, requestKey = crypto.randomUUID()) {
  const response = await fetch(new URL(`/api/${route}`, url), {
    redirect: 'error', signal: AbortSignal.timeout(30_000),
    ...(input !== undefined && { method: 'POST', body: JSON.stringify(input) }),
    headers: { ...(token && { authorization: `Bearer ${token}` }),
      ...(input !== undefined && { 'content-type': 'application/json', 'idempotency-key': requestKey }) },
  });
  const body = await response.json().catch(() => ({}));
  assert(response.ok, `Hosted API ${route} returned HTTP ${response.status}: ${body.error ?? 'unknown error'}`);
  return body;
}

const challenge = await api('auth/challenge', { wallet: actor });
({ token } = await api('auth/verify', { id: challenge.id,
  signature: await account.signMessage({ message: challenge.message }) }));
const path = `agreements/${id}`;
let current = await api(path);
let agreement = current.agreement;
assert.equal(agreement[role], actor, `Protected signer does not match the agreement ${role}.`);
let jobs = current.jobs;
const previous = jobs.filter(job => job.kind === `payment:${step}`).at(-1);
let journal;
try { journal = JSON.parse(await readFile(journalPath, 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
if (journal) assert(journal.origin === url.origin && journal.id === id && journal.step === step
  && /^0x[\da-f]{64}$/i.test(journal.hash), 'Journal does not match this settlement step.');
let hash = previous?.tx_hash ?? journal?.hash;
let job = previous;
if (!hash) {
  assert(!previous, 'An untracked reservation exists. Recover its original hash before another broadcast.');
  const expected = paymentIntent(agreement, actor, step);
  const cap = BigInt(process.env.SEPOLIA_MAX_GAS_WEI ?? '0');
  assert(cap > 0n && await client.getBalance({ address: account.address }) >= cap,
    'Signer balance is below the authorised gas ceiling.');
  const reserved = await api(`${path}/payment/${step}`, {}, `agent-reserve-${step}-${id}`);
  job = reserved.queuedJob;
  const intent = job.intent;
  for (const [field, value] of Object.entries(expected)) assert.equal(intent[field], value, `Reservation mismatch: ${field}`);
  const gas = BigInt(intent.gas);
  const maxFeePerGas = BigInt(intent.maxFeePerGas);
  const maxPriorityFeePerGas = BigInt(intent.maxPriorityFeePerGas);
  assert(gas > 0n && maxFeePerGas > 0n && maxPriorityFeePerGas >= 0n && maxPriorityFeePerGas <= maxFeePerGas
    && gas * maxFeePerGas <= cap, 'Invalid or unauthorised fee quote.');
  const nonce = await client.getTransactionCount({ address: account.address, blockTag: 'pending' });
  const serializedTransaction = await account.signTransaction({ type: 'eip1559', chainId: sepolia.id, nonce,
    to: intent.to, data: intent.data, value: 0n, gas, maxFeePerGas, maxPriorityFeePerGas });
  hash = keccak256(serializedTransaction);
  await writeFile(journalPath, JSON.stringify({ origin: url.origin, id, step, jobId: job.id, hash, intent }) + '\n',
    { flag: 'wx', mode: 0o600, flush: true });
  console.log(JSON.stringify({ signer: actor, step, jobId: job.id, hash, status: 'signed' }));
  try { assert.equal(await client.sendRawTransaction({ serializedTransaction }), hash, 'RPC returned an unexpected hash.'); }
  catch { throw new Error(`Broadcast outcome unknown for ${hash}. Preserve the journal and reconcile this hash.`); }
}
assert(!journal || journal.hash === hash, 'Tracked hash differs from the private journal.');
if (!job.tx_hash) {
  await client.getTransaction({ hash });
  await api(`${path}/track/${job.id}`, { hash }, `agent-track-${step}-${id}`);
}
await api(`${path}/poll`, {}, `agent-poll-${step}-${id}`);
const intent = job.intent ?? journal?.intent;
assert(intent, 'The original reservation quote is unavailable.');
const receipt = await verifyPayment({ SEPOLIA_RPC_URL: verifierRpc }, agreement, intent, hash);
if (!receipt) {
  console.log(JSON.stringify({ signer: actor, step, hash, status: 'pending_finality',
    recovery: 'Resume against the same journal.' }));
  process.exit(2);
}
current = await api(path);
const result = { signer: actor, step, hash, receipt, persistedState: current.agreement.state,
  persistedReceipt: current.agreement.paymentReceipts?.[step] ?? null };
if (step === 'collect' || step === 'refund-on-rejection' || step === 'refund') {
  const abi = parseAbi(['function balanceOf(address) view returns (uint256)']);
  const block = BigInt(receipt.block);
  const before = await client.readContract({ address: USDC, abi, functionName: 'balanceOf', args: [account.address], blockNumber: block - 1n });
  const after = await client.readContract({ address: USDC, abi, functionName: 'balanceOf', args: [account.address], blockNumber: block });
  assert(after - before === BigInt(AMOUNT), 'The beneficiary did not receive the exact agreed token amount.');
  result.beneficiaryBalance = { before: before.toString(), after: after.toString(), change: (after - before).toString() };
}
console.log(JSON.stringify(result, null, 2));
if (current.agreement.state !== expectedState || current.agreement.paymentReceipts?.[step]?.hash !== hash) process.exitCode = 2;
