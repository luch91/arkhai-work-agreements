import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createAccount, createClient, isSuccessful, studioDevnet } from '../compat/studio-next/worker-sdk.mjs';
import { quoteOperation, submitQuotedOperation } from '../compat/studio-next/fees.mjs';
import { reserveJob } from '../compat/studio-next/job-store.mjs';
import { verifyStudioNext } from '../compat/studio-next/network.mjs';
import { sha256 } from '../src/evidence.mjs';
import profile from '../compat/studio-next/profiles/counsel-fee-profile.json' with { type: 'json' };

const EXPECTED = '0x762ff3b1946cc7e2bedc746c649a7cdf2d47a9f2';
const HASH = /^0x[0-9a-f]{64}$/i;
const key = process.env.STUDIO_NEXT_OPERATOR_KEY;
assert(HASH.test(key ?? ''), 'The protected Studio-dev signer is unavailable.');
const account = createAccount(key);
assert.equal(account.address.toLowerCase(), EXPECTED, 'Protected signer does not match the authorised Studio-dev operator.');
const maxFee = BigInt(process.env.STUDIO_NEXT_MAX_FEE ?? '0');
assert(maxFee > 0n, 'Set the authorised Studio-dev fee ceiling.');
await verifyStudioNext();
const source = await readFile(new URL('../compat/studio-next/contracts/counsel_supervisor.py', import.meta.url), 'utf8');
const reader = createClient({ chain: studioDevnet });
const schema = await reader.getContractSchemaForCode(source);
assert(schema?.methods?.evaluate && schema.methods.get_decision, 'Studio-dev did not produce the expected Counsel schema.');
const operation = { kind: 'deploy', code: source, args: [], payableValue: '0' };
const quote = await quoteOperation(reader, operation, profile);
assert(quote.fees.feeValue <= maxFee, 'Counsel deployment quote exceeds the authorised fee ceiling.');
const record = { jobId: 'pilot-counsel-structured-v2', jobHash: sha256(source), submitter: account.address };
const slot = await reserveJob(new URL('../data/studio-next/', import.meta.url), record);
let transactionId = slot.submitted?.transactionId;
if (!transactionId) {
  const writer = createClient({ chain: studioDevnet, account });
  transactionId = await submitQuotedOperation(writer, operation, quote, { maxFee, maxPayableValue: 0n });
  assert(HASH.test(transactionId), 'Studio-dev did not return a deployment transaction hash.');
  await slot.save(transactionId);
  console.log(JSON.stringify({ status: 'broadcast', transactionId, signer: account.address,
    sourceHash: record.jobHash, quotedFee: quote.fees.feeValue.toString() }));
}
const receipt = await reader.getTransaction({ hash: transactionId });
if (receipt.statusName !== 'FINALIZED') {
  console.log(JSON.stringify({ status: receipt.statusName, transactionId }));
  process.exitCode = 2;
} else {
  assert(isSuccessful(receipt) && receipt.from_address?.toLowerCase() === EXPECTED
    && /^0x[0-9a-f]{40}$/i.test(receipt.to_address ?? ''), 'Finalized deployment receipt is invalid.');
  const authorised = await reader.readContract({ address: receipt.to_address, functionName: 'get_authorized_submitter',
    args: [], transactionHashVariant: 'latest-final' });
  assert.equal(String(authorised).toLowerCase(), EXPECTED, 'New Counsel supervisor has the wrong authorised submitter.');
  console.log(JSON.stringify({ status: 'FINALIZED', transactionId, supervisor: receipt.to_address,
    signer: account.address, sourceHash: record.jobHash, quotedFee: quote.fees.feeValue.toString() }, null, 2));
}
