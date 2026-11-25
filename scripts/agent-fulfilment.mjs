import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createPublicClient, http, keccak256, verifyMessage } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { termsMessage } from '../app/domain.mjs';
import { paymentIntent, verifyPayment } from '../app/payment.mjs';

async function main() {
  const [origin, id, journalPath, mode, recordPath] = process.argv.slice(2);
  assert(origin && /^[\da-f-]{36}$/i.test(id) && journalPath,
    'Usage: agent-fulfilment.mjs <https-origin> <agreement-id> <journal-path>');
  const url = new URL(origin);
  const loopback = url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname);
  assert((url.protocol === 'https:' || loopback) && !url.username && !url.password,
    'Use the trusted HTTPS workspace origin or a local Wrangler tunnel.');
  const key = process.env.SEPOLIA_OPERATOR_KEY;
  assert(/^0x[\da-f]{64}$/i.test(key ?? ''), 'Bind the accepted fulfiller signer as SEPOLIA_OPERATOR_KEY.');
  const account = privateKeyToAccount(key);
  const actor = account.address.toLowerCase();
  if (process.env.ARKHAI_EXPECTED_FULFILLER) assert.equal(actor, process.env.ARKHAI_EXPECTED_FULFILLER, 'Vault signer does not match the pilot fulfiller.');
  if (mode === '--address-only') { console.log(actor); return; }
  const path = `agreements/${id}`;
  let token;
  async function api(route, input, requestKey = crypto.randomUUID()) {
    const response = await fetch(new URL(`/api/${route}`, url), {
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
      ...(input !== undefined && { method: 'POST', body: JSON.stringify(input) }),
      headers: { ...(token && { authorization: `Bearer ${token}` }),
        ...(input !== undefined && { 'content-type': 'application/json', 'idempotency-key': requestKey }) },
    });
    assert(response.ok, `Hosted API ${route} returned HTTP ${response.status}.`);
    return response.json();
  }
  const challenge = await api('auth/challenge', { wallet: actor });
  ({ token } = await api('auth/verify', { id: challenge.id,
    signature: await account.signMessage({ message: challenge.message }) }));
  let { agreement, jobs, events = [] } = await api(path);
  assert(agreement.id === id && agreement.fulfiller === actor && agreement.signatures?.fulfiller,
    'Signer must match the accepted fulfiller.');
  const acceptanceOrigin = process.env.ARKHAI_ACCEPTANCE_ORIGIN || url.origin;
  assert(await verifyMessage({ address: account.address, message: termsMessage(acceptanceOrigin, agreement, 'fulfiller'),
    signature: agreement.signatures.fulfiller }), 'Saved acceptance signature does not match the signer.');
  if (mode === '--inspect') {
    const payerAcceptanceVerified = await verifyMessage({ address: agreement.payer,
      message: termsMessage(acceptanceOrigin, agreement, 'payer'), signature: agreement.signatures.payer });
    console.log(JSON.stringify({ signer: actor, acceptanceVerified: true, payerAcceptanceVerified,
      revision: agreement.revision, state: agreement.state, evidenceCount: agreement.evidence?.length ?? 0,
      disputeState: agreement.dispute?.state ?? null, decisionResult: agreement.adjudication?.result ?? null,
      settlement: agreement.settlement ?? null, auditActions: events.map(event => event.action),
      fulfilment: agreement.fulfilment ?? null, jobs: jobs.filter(job => job.kind === 'payment:fulfilment') }));
    return;
  }
  if (mode === '--submit-record') {
    assert(recordPath, 'Provide the verified fulfilment record path.');
    assert.equal(agreement.state, 'funded', 'The agreement is not ready for a new fulfilment record.');
    const record = JSON.parse(await readFile(recordPath, 'utf8'));
    assert(typeof record.statement === 'string' && Array.isArray(record.deliverables),
      'The fulfilment record must contain a statement and deliverables.');
    await api(`${path}/fulfil`, record);
    ({ agreement, jobs } = await api(path));
  }
  assert(agreement.fulfilment?.canonical, 'The hosted agreement has no saved fulfilment record.');
  const client = createPublicClient({ chain: sepolia, transport: http(
    process.env.SEPOLIA_RPC_URL || 'https://sepolia.gateway.tenderly.co', { retryCount: 0, timeout: 12_000 }) });
  assert.equal(await client.getChainId(), sepolia.id, 'RPC must identify as Sepolia.');
  const reservations = jobs.filter(job => job.kind === 'payment:fulfilment');
  const previous = reservations.at(-1);
  let journal;
  try { journal = JSON.parse(await readFile(journalPath, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (journal) {
    assert(journal.origin === url.origin && journal.id === id && journal.jobId === previous?.id &&
      /^0x[\da-f]{64}$/i.test(journal.hash), 'Journal does not match the current hosted reservation.');
  }
  let hash = previous?.tx_hash ?? journal?.hash;
  let job = previous;
  if (!hash) {
    assert(!previous,
      'An untracked reservation exists. Recover its original hash before attempting another broadcast.');
    const expected = paymentIntent(agreement, actor, 'fulfilment');
    const cap = BigInt(process.env.SEPOLIA_MAX_GAS_WEI ?? '0');
    assert(cap > 0n, 'Set the authorised SEPOLIA_MAX_GAS_WEI.');
    assert(await client.getBalance({ address: account.address }) >= cap, 'Fulfiller balance is below the configured gas ceiling.');
    const reserved = await api(`${path}/payment/fulfilment`, {});
    job = reserved.queuedJob;
    const intent = job.intent;
    for (const [field, value] of Object.entries(expected)) assert.equal(intent[field], value, `Reservation mismatch: ${field}`);
    const gas = BigInt(intent.gas);
    const maxFeePerGas = BigInt(intent.maxFeePerGas);
    const maxPriorityFeePerGas = BigInt(intent.maxPriorityFeePerGas);
    assert(gas > 0n && maxFeePerGas > 0n && maxPriorityFeePerGas >= 0n &&
      maxPriorityFeePerGas <= maxFeePerGas && gas * maxFeePerGas <= cap, 'Invalid or unauthorised fee quote.');
    const nonce = await client.getTransactionCount({ address: account.address, blockTag: 'pending' });
    const serializedTransaction = await account.signTransaction({ type: 'eip1559', chainId: sepolia.id,
      nonce, to: intent.to, data: intent.data, value: 0n, gas, maxFeePerGas, maxPriorityFeePerGas });
    hash = keccak256(serializedTransaction);
    await writeFile(journalPath, JSON.stringify({ origin: url.origin, id, jobId: job.id, hash, intent }) + '\n',
      { flag: 'wx', mode: 0o600, flush: true });
    console.log(JSON.stringify({ signer: actor, jobId: job.id, hash, status: 'signed' }));
    try {
      assert.equal(await client.sendRawTransaction({ serializedTransaction }), hash, 'RPC returned an unexpected hash.');
    } catch {
      throw new Error('Broadcast outcome unknown. Keep the journal and reconcile the original hash.');
    }
  }
  assert(!journal || journal.hash === hash, 'Tracked hash differs from the journal.');
  if (!job.tx_hash) {
    try { await client.getTransaction({ hash }); }
    catch { throw new Error('Original hash is not visible to the RPC. Keep the journal and reconcile the reservation.'); }
    await api(`${path}/track/${job.id}`, { hash });
  }
  await api(`${path}/poll`, {});
  const current = await api(path);
  const quote = job.intent ?? journal?.intent ?? (agreement.queuedJob?.id === job.id ? agreement.queuedJob.intent : null);
  assert(quote, 'The original reservation quote is unavailable. Check the hosted job before verification.');
  let receipt;
  try { receipt = await verifyPayment({ SEPOLIA_RPC_URL: process.env.SEPOLIA_VERIFY_RPC_URL ||
    'https://ethereum-sepolia-rpc.publicnode.com' }, agreement, quote, hash); }
  catch { throw new Error(`Independent receipt verification is pending or failed for ${hash}. Rerun to check the same hash.`); }
  console.log(JSON.stringify({ signer: actor, hash, receipt, state: current.agreement.state,
    persistedUid: current.agreement.fulfilment?.uid ?? null }));
  if (!receipt?.uid || current.agreement.fulfilment?.uid !== receipt.uid ||
    current.agreement.state !== 'under_review') process.exitCode = 2;
}

main().catch(error => {
  console.error(typeof error?.message === 'string' ? error.message : `Agent fulfilment failed (${error?.name ?? 'unknown'}).`);
  process.exitCode = 1;
});
