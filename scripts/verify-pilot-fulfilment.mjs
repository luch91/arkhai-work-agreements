import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyPayment } from '../app/payment.mjs';

const id = '6f61265a-56d1-4988-942b-ce976c56cba0';
const jobId = `${id}.fulfilment.1`;
const hash = '0xfde22e2784feb88a5780bebafe781103357df261781f7acfe3155a3e99787929';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wrangler = join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const sql = `SELECT snapshot FROM agreement_events WHERE agreement_id='${id}' AND revision=9;
  SELECT intent,receipt,status FROM jobs WHERE id='${jobId}';`;
const output = execFileSync(process.execPath, [wrangler, 'd1', 'execute', 'arkhai-work-agreements',
  '--remote', '--json', '--command', sql], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const results = JSON.parse(output);
const agreement = JSON.parse(results[0].results[0].snapshot);
const job = results[1].results[0];
const intent = JSON.parse(job.intent);
const stored = JSON.parse(job.receipt);
assert.equal(job.status, 'verified');
const verified = await verifyPayment({ SEPOLIA_RPC_URL: process.env.SEPOLIA_VERIFY_RPC_URL ||
  'https://sepolia.gateway.tenderly.co' }, agreement, intent, hash);
assert.deepEqual(verified, stored);
assert.equal(verified.uid, '0x882e14e485214cbe37c03be1d43dfe54ee43d0ea7a08de78a5135c8fbd3242a6');
console.log(JSON.stringify({ agreementId: id, fulfilmentHash: agreement.fulfilment.hash,
  escrowUid: agreement.escrow.uid, ...verified }, null, 2));
