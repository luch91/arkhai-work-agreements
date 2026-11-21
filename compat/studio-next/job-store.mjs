import { mkdir, readFile, writeFile } from 'node:fs/promises';

export async function reserveJob(directory, record) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(record.jobId ?? '')) throw new Error('A stable job ID is required.');
  const slot = new URL(`${record.jobId}/`, directory);
  const intent = new URL('intent.json', slot);
  const receipt = new URL('receipt.json', slot);
  await mkdir(directory, { recursive: true });
  try {
    await mkdir(slot);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    let saved;
    try {
      saved = JSON.parse(await readFile(intent, 'utf8'));
    } catch (readError) {
      if (readError.code !== 'ENOENT' && !(readError instanceof SyntaxError)) throw readError;
      throw unresolved();
    }
    if (saved.jobHash !== record.jobHash || saved.submitter !== record.submitter) {
      throw new Error('This job ID is bound to different bytes or a different signer.');
    }
    try {
      const result = JSON.parse(await readFile(receipt, 'utf8'));
      if (!/^0x[0-9a-f]{64}$/i.test(result.transactionId)) throw unresolved();
      return { submitted: result };
    } catch (readError) {
      if (readError.code !== 'ENOENT' && !(readError instanceof SyntaxError)) throw readError;
      throw unresolved();
    }
  }
  await writeFile(intent, JSON.stringify(record), { flag: 'wx' });
  return {
    async save(transactionId) {
      const result = { ...record, transactionId };
      await writeFile(receipt, JSON.stringify(result), { flag: 'wx' });
      return result;
    },
  };
}

function unresolved() {
  return new Error('Submission is unresolved. Recover the existing transaction from signer history.');
}
