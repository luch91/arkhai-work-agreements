import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const [mode] = process.argv.slice(2);
assert(['before', 'after'].includes(mode), 'Pass before or after.');
const execute = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const query = `SELECT agreement_id,revision,action,snapshot FROM agreement_events WHERE
 (agreement_id='6f61265a-56d1-4988-942b-ce976c56cba0' AND revision IN (19,25)) OR
 (agreement_id='f64e2ef9-29d6-46f8-ba52-44fb8be83c06' AND revision=16) OR
 (agreement_id='5ba9a475-b61a-45d5-914b-208742b8b409' AND revision=16)
 ORDER BY agreement_id,revision;`;
const { stdout } = await execute(process.execPath, [fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url)),
  'd1', 'execute', 'arkhai-work-agreements', '--remote', '--json', '--command', query],
{ cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 120_000 });
const [result] = JSON.parse(stdout);
assert(result.success);
assert.equal(result.results.length, 4, 'Expected every protected historical revision.');
const revisions = result.results.map(({ agreement_id, revision, action, snapshot }) => ({
  agreement: agreement_id, revision, action, sha256: createHash('sha256').update(snapshot).digest('hex'),
}));
const directory = new URL('../artifacts/finalization/', import.meta.url);
await mkdir(directory, { recursive: true });
if (mode === 'after') {
  const before = JSON.parse(await readFile(new URL('protected-before.json', directory), 'utf8'));
  assert.deepEqual(revisions, before.revisions, 'A protected historical revision changed during the release.');
}
const evidence = { capturedAt: new Date().toISOString(), mode, revisions };
await writeFile(new URL(`protected-${mode}.json`, directory), JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence, null, 2));
