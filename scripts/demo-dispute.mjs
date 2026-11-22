import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { getAdjudication } from '../compat/studio-next/read-adjudication.mjs';
import { sha256 } from '../src/evidence.mjs';

const harness = 'scripts/record-deficient-evidence.mjs';
const proof = JSON.parse(await readFile(new URL('../compat/studio-next/evidence/deficient-fix.json', import.meta.url)));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });

try {
  if (git('diff', '--name-only', proof.fixture.revision, '--', harness, 'fixtures/order-service').trim()) {
    throw new Error('The fixture and harness must match the adjudicated revision.');
  }
  const current = JSON.parse(execFileSync(process.execPath, [harness], { encoding: 'utf8' }));
  const { revision, node, ...recorded } = proof.fixture;
  const { revision: currentRevision, node: currentNode, ...observed } = current;
  if (currentRevision !== git('rev-parse', 'HEAD').trim() || !node.startsWith('v24.')) {
    throw new Error('The fixture report revision or recorded runtime is invalid.');
  }
  if (!isDeepStrictEqual(recorded, observed)) throw new Error('The fixture no longer reproduces the recorded result.');
  console.log(`Fixture ${revision.slice(0, 12)} reproduced on ${currentNode}`);
  console.log(`Sequential retries: ${observed.sequentialPersisted} persisted order`);
  console.log(`Overlapping retries: ${observed.overlappingPersisted} persisted orders, expected ${observed.expectedOverlappingPersisted}`);

  const live = await getAdjudication(proof);
  const report = new URL(live.input.evidenceReferences[0]).searchParams.get('report');
  if (!report || sha256(report).slice(2) !== proof.reportSha256 || !isDeepStrictEqual(JSON.parse(report), proof.fixture)
      || live.inputHash !== proof.inputHash || !isDeepStrictEqual(live.decision, proof.decision)) {
    throw new Error('The finalized adjudication does not match the recorded evidence.');
  }
  console.log(`GenLayer Studio-dev: ${live.receipt.statusName}, ${live.decision.verdict}`);
  console.log(live.decision.reason);
  console.log(`https://explorer-studio-dev.genlayer.com/tx/${proof.transactionId}`);
  console.log('Escrow scope: synthetic identifiers. No Sepolia settlement was attempted.');
} catch (error) {
  console.error(error.shortMessage ?? error.message);
  process.exitCode = 1;
}
