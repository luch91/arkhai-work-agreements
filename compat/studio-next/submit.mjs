import { readFile } from 'node:fs/promises';
import { createAccount, createClient, isSuccessful } from 'genlayer-js';
import { studioDevnet } from 'genlayer-js/chains';
import { sha256 } from '../../src/evidence.mjs';
import { verifyStudioNext } from './network.mjs';
import { quoteOperation, submitQuotedOperation, units } from './fees.mjs';
import { reserveJob } from './job-store.mjs';

const HASH = /^0x[0-9a-f]{64}$/i;
const json = value => JSON.stringify(value, (_, item) => typeof item === 'bigint' ? item.toString() : item, 2);

async function main() {
  const [verb, file, ...rest] = process.argv.slice(2);
  if (verb === 'track' && HASH.test(file) && rest.length === 0) {
    await verifyStudioNext();
    const client = createClient({ chain: studioDevnet });
    const receipt = await client.waitForFinalization({ hash: file, fullTransaction: true });
    console.log(json({ receipt, successful: isSuccessful(receipt) }));
    if (!isSuccessful(receipt)) process.exitCode = 1;
    return;
  }
  if (!['quote', 'send'].includes(verb) || !file || rest.length > 0) {
    throw new Error('Usage: node submit.mjs quote|send <job.json> or node submit.mjs track <txHash>');
  }

  const source = await readFile(file, 'utf8');
  const { id, operation, profile, appealRounds = 0 } = JSON.parse(source);
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id ?? '')) throw new Error('A stable job ID is required.');
  if (!['deploy', 'write'].includes(operation?.kind)) throw new Error('Unknown job operation.');

  await verifyStudioNext();
  const reader = createClient({ chain: studioDevnet });
  const quote = await quoteOperation(reader, operation, profile, { appealRounds });
  if (verb === 'quote') {
    console.log(json({ jobId: id, fees: quote.fees, payableValue: quote.payableValue }));
    return;
  }

  const privateKey = process.env.STUDIO_NEXT_OPERATOR_KEY;
  if (!HASH.test(privateKey ?? '')) throw new Error('A separate Studio-dev test signer is required.');
  const maxFee = units(process.env.STUDIO_NEXT_MAX_FEE, 'Authorised maximum fee');
  const maxPayableValue = units(process.env.STUDIO_NEXT_MAX_PAYABLE_VALUE, 'Authorised maximum payable value');
  if (quote.fees.feeValue > maxFee || quote.payableValue > maxPayableValue) {
    throw new Error('The live quote exceeds the authorised fee or payable value.');
  }
  const account = createAccount(privateKey);
  const client = createClient({ chain: studioDevnet, account });
  const directory = new URL('../../data/studio-next/', import.meta.url);
  const record = { jobId: id, jobHash: sha256(source), submitter: account.address };
  const slot = await reserveJob(directory, record);
  if (slot.submitted) {
    console.log(json(slot.submitted));
    return;
  }
  const transactionId = await submitQuotedOperation(client, operation, quote, { maxFee, maxPayableValue });
  if (!HASH.test(transactionId)) throw new Error('The SDK did not return a transaction hash.');
  console.log(json({ ...record, transactionId }));
  await slot.save(transactionId);
}

try {
  await main();
} catch (error) {
  console.error(error.shortMessage ?? error.message);
  process.exitCode = 1;
}
