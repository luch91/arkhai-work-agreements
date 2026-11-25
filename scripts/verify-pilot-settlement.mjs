import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, http, parseAbi } from 'viem';
import { sepolia } from 'viem/chains';
import { verifyPayment } from '../app/payment.mjs';
import { createClient, studioDevnet } from '../compat/studio-next/worker-sdk.mjs';
import { readAdjudication } from '../compat/studio-next/read-adjudication.mjs';
import { USDC } from '../app/domain.mjs';

const agreementId = '6f61265a-56d1-4988-942b-ce976c56cba0';
const counselHash = '0xd3a89a2bd7eee0944dd143634cc49980740b4a276ccb900df63e831768d144ce';
const arbitrationHash = '0xebb8bc43b9af61409aae9e6b8f01c08b896def490fc950b369086dd0a38e2250';
const collectionHash = '0xba3831bf3d41cea1b77f7b8ed49289793769f80c0889e98b5263522c968664e4';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wrangler = join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const sql = `SELECT revision,snapshot FROM agreement_events WHERE agreement_id='${agreementId}' AND revision IN (22,24,25) ORDER BY revision;
  SELECT id,intent,receipt,status,tx_hash FROM jobs WHERE agreement_id='${agreementId}' AND id IN
  ('${agreementId}.assessment.2','${agreementId}.arbitrate.1','${agreementId}.collect.1') ORDER BY id;`;
const output = execFileSync(process.execPath, [wrangler, 'd1', 'execute', 'arkhai-work-agreements',
  '--remote', '--json', '--command', sql], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const [eventsResult, jobsResult] = JSON.parse(output);
const events = new Map(eventsResult.results.map(row => [row.revision, JSON.parse(row.snapshot)]));
const jobs = new Map(jobsResult.results.map(row => [row.id, row]));
const finalAgreement = events.get(25);
assert.equal(finalAgreement.state, 'settled');
assert.equal(finalAgreement.revision, 25);

const endpoint = process.env.SEPOLIA_VERIFY_RPC_URL || 'https://sepolia.gateway.tenderly.co';
const env = { SEPOLIA_RPC_URL: endpoint };
const checks = [];
for (const [revision, suffix, hash] of [[22, 'arbitrate.1', arbitrationHash], [24, 'collect.1', collectionHash]]) {
  const job = jobs.get(`${agreementId}.${suffix}`);
  assert.equal(job.status, 'verified');
  assert.equal(job.tx_hash, hash);
  const verified = await verifyPayment(env, events.get(revision), JSON.parse(job.intent), hash);
  assert.deepEqual(verified, JSON.parse(job.receipt));
  checks.push(verified);
}

const assessment = jobs.get(`${agreementId}.assessment.2`);
assert.equal(assessment.status, 'verified');
assert.equal(assessment.tx_hash, counselHash);
const assessmentIntent = JSON.parse(assessment.intent);
assert.equal(assessmentIntent.active.canonicalInput.length > 0, true);
const counsel = await readAdjudication(createClient({ chain: studioDevnet }), {
  address: finalAgreement.decision.address,
  signer: '0x762FF3b1946cc7e2bedC746c649A7CDF2D47A9f2',
  transactionId: counselHash,
  canonicalInput: assessmentIntent.active.canonicalInput,
});
assert.equal(counsel.decision.verdict, 'approve');
assert.equal(counsel.inputHash, finalAgreement.decision.inputHash);

const payment = createPublicClient({ chain: sepolia, transport: http(endpoint, { timeout: 15_000, retryCount: 1 }) });
const collectionBlock = BigInt(checks[1].blockNumber);
const abi = parseAbi(['function balanceOf(address) view returns (uint256)']);
const [before, after] = await Promise.all([
  payment.readContract({ address: USDC, abi, functionName: 'balanceOf', args: [finalAgreement.fulfiller], blockNumber: collectionBlock - 1n }),
  payment.readContract({ address: USDC, abi, functionName: 'balanceOf', args: [finalAgreement.fulfiller], blockNumber: collectionBlock }),
]);
assert.equal(after - before, 1_000_000n);

console.log(JSON.stringify({ agreementId, revision: finalAgreement.revision, state: finalAgreement.state,
  counsel: { hash: counselHash, status: counsel.receipt.statusName, inputHash: counsel.inputHash,
    supervisor: finalAgreement.decision.address, verdict: counsel.decision.verdict },
  arbitration: checks[0], collection: checks[1], balance: { beneficiary: finalAgreement.fulfiller,
    before: before.toString(), after: after.toString(), increase: (after - before).toString() },
}, null, 2));
