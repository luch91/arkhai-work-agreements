import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const repository = 'luch91/arkhai-work-agreements';
const sourceCommit = '8c23adfb941da82c6d73c3311944338b60bbbfee';
const reviewCommit = '46d4294e621fe2d0f3bb19095847bfb3c21bcd2a';
const runId = 46132472241;
const execute = promisify(execFile);
const get = async path => JSON.parse((await execute('gh', ['api', `repos/${repository}/${path}`],
  { encoding: 'utf8', timeout: 60_000, maxBuffer: 16 * 1024 * 1024 })).stdout);
const [pull, run, files] = await Promise.all([get('pulls/1'), get(`actions/runs/${runId}`), get('pulls/1/files?per_page=100')]);
assert.equal(run.head_sha, reviewCommit);
assert.equal(run.conclusion, 'success');
assert.equal(run.repository.full_name, repository);
const report = JSON.parse(await readFile(new URL('../app/public/evidence/idempotency-check.json', import.meta.url), 'utf8'));
assert.equal(report.sourceCommit, sourceCommit);
const equivalence = [];
for (const source of report.sources) {
  const { stdout } = await execute('gh', ['api', '-H', 'Accept: application/vnd.github.raw+json',
    `repos/${repository}/contents/${source.path}?ref=${reviewCommit}`], { encoding: 'buffer', timeout: 60_000 });
  const digest = `0x${createHash('sha256').update(stdout).digest('hex')}`;
  assert.equal(digest, source.sha256, 'Review commit does not contain the exact reproduced source bytes.');
  equivalence.push({ path: source.path, sha256: digest });
}
const evidence = {
  schemaVersion: 1, retrievedAt: new Date().toISOString(), sourceCommit, reviewCommit,
  pullRequest: { url: pull.html_url, number: pull.number, state: pull.state, draft: pull.draft,
    baseCommit: pull.base.sha, observedHeadCommit: pull.head.sha,
    note: 'Public review record for the new implementation. This snapshot does not fabricate or replace an absent historical PR.' },
  changedFiles: files.map(file => ({ path: file.filename, status: file.status, changes: file.changes })),
  ci: { id: run.id, url: run.html_url, commit: run.head_sha, workflow: run.path, status: run.status,
    conclusion: run.conclusion, startedAt: run.run_started_at, updatedAt: run.updated_at, logsUrl: run.logs_url },
  sourceEquivalence: equivalence,
  reproducibleEnvironment: { runtime: 'Node.js 24', commands: ['npm ci', 'node --test test/order-service.test.mjs', 'node scripts/record-deficient-evidence.mjs'],
    reportPath: 'app/public/evidence/idempotency-check.json',
    readOnlyStagingPath: '/evidence/idempotency-check.json',
    note: 'The staging endpoint serves versioned synthetic observations. It does not claim to execute an order API on each GET.' },
  limitations: ['CI and PR metadata were retrieved from GitHub. The snapshot is bound by its eventual immutable commit and content digest.',
    'The fixture sources are byte-identical at sourceCommit and reviewCommit. Other product files differ between those commits.',
    'CI logs remain available at the provider URL; reproduction output is retained in the adjacent report.'],
};
await writeFile(new URL('../app/public/evidence/review-and-ci.json', import.meta.url), JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify({ sourceCommit, reviewCommit, runId, conclusion: run.conclusion, verifiedSourceFiles: equivalence.length }));
