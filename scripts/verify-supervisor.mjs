import { readFile } from 'node:fs/promises';
import { createClient } from 'genlayer-js';
import { studionet } from 'genlayer-js/chains';
import { readVerifiedSupervisorDecision } from '../src/supervisor-evidence.mjs';

try {
  const [file, ...extra] = process.argv.slice(2);
  if (!file || extra.length > 0) throw new Error('Usage: node scripts/verify-supervisor.mjs <query.json>');
  const query = JSON.parse(await readFile(file, 'utf8'));
  const client = createClient({ chain: studionet, endpoint: 'https://studio.genlayer.com/api' });
  const result = await readVerifiedSupervisorDecision(client, query);
  console.log(JSON.stringify(result, null, 2));
  if (result.status === 'pending') process.exitCode = 2;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
