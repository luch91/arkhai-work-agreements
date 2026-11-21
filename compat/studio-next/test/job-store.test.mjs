import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { reserveJob } from '../job-store.mjs';

test('one attempt wins, an ambiguous attempt is locked, and completed retries return the saved hash', async context => {
  const path = await mkdtemp(join(tmpdir(), 'studio-next-'));
  context.after(() => rm(path, { recursive: true, force: true }));
  const directory = pathToFileURL(path + sep);
  const record = { jobId: 'assessment-1', jobHash: 'digest', submitter: 'operator' };
  const attempts = await Promise.allSettled([reserveJob(directory, record), reserveJob(directory, record)]);
  assert.equal(attempts.filter(attempt => attempt.status === 'fulfilled').length, 1);
  assert.match(attempts.find(attempt => attempt.status === 'rejected').reason.message, /unresolved/);
  const slot = attempts.find(attempt => attempt.status === 'fulfilled').value;
  await assert.rejects(reserveJob(directory, record), /unresolved/);
  const transactionId = `0x${'a'.repeat(64)}`;
  await slot.save(transactionId);
  assert.equal((await reserveJob(directory, record)).submitted.transactionId, transactionId);
  await assert.rejects(reserveJob(directory, { ...record, jobHash: 'other' }), /different bytes/);
});
