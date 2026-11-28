import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) => execFileSync('git', ['-c', `safe.directory=${root.replace(/\\/g, '/').replace(/\/$/, '')}`, ...args],
  { cwd: root, encoding: 'utf8' }).trim();
const sourceCommit = git('rev-parse', 'HEAD');
const sourcePaths = ['fixtures/order-service', 'test/order-service.test.mjs', 'scripts/record-deficient-evidence.mjs', 'scripts/collect-handover-evidence.mjs'];
assert.equal(git('status', '--porcelain', '--', ...sourcePaths), '', 'Commit the exact sources and collector before recording evidence.');
const run = args => execFileSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 60_000,
  env: { ...process.env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'safe.directory', GIT_CONFIG_VALUE_0: root.replace(/\\/g, '/').replace(/\/$/, '') } });
const positive = run(['--test', '--test-reporter=tap', 'test/order-service.test.mjs']);
assert.match(positive, /# pass 5\b/);
assert.match(positive, /# fail 0\b/);
const deficient = JSON.parse(run(['scripts/record-deficient-evidence.mjs']));
assert.equal(deficient.revision, sourceCommit);
assert.equal(deficient.sequentialPersisted, 1);
assert.equal(deficient.overlappingPersisted, 2);
const files = ['fixtures/order-service/orders.mjs', 'fixtures/order-service/deficient-orders.mjs',
  'fixtures/order-service/api.mjs', 'fixtures/order-service/retry-worker.mjs', 'fixtures/order-service/deficient-worker.mjs',
  'test/order-service.test.mjs', 'scripts/record-deficient-evidence.mjs'];
const sources = [];
for (const path of files) {
  const bytes = await readFile(new URL(`../${path}`, import.meta.url));
  sources.push({ path, commit: sourceCommit, sha256: `0x${createHash('sha256').update(bytes).digest('hex')}`,
    url: `https://raw.githubusercontent.com/luch91/arkhai-work-agreements/${sourceCommit}/${path}` });
}
const report = {
  schemaVersion: 1, collectedAt: new Date().toISOString(), sourceCommit,
  environment: { runtime: process.version, platform: process.platform, arch: process.arch,
    storage: 'Node.js built-in SQLite', data: 'Synthetic non-production orders' },
  provenance: 'Executed by the repository evidence collector. Digests bind source bytes; they do not independently establish report truth.',
  sources, successful: { command: 'node --test --test-reporter=tap test/order-service.test.mjs', exitStatus: 0,
    testsPassed: 5, testsFailed: 0, concurrency: { workers: 2, requestsPerWorker: 8, sameKeyRequests: 16, expectedOrders: 1 },
    cases: ['Sequential retries', 'Concurrent retries', 'Distinct keys', 'Rejected request recovery', 'Changed-payload conflict'],
    log: positive }, deficient,
  limitations: ['Local synthetic order service, not a production order API.',
    'The deficient harness deliberately synchronises two workers between lookup and insertion to reproduce the race.',
    'A report is evidence for adjudication; it is not a substitute for running the pinned harness.',
    'CI run and PR metadata are retained separately and must match their stated commits.'],
};
const output = new URL('../app/public/evidence/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('idempotency-check.json', output), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ sourceCommit, successfulTests: 5, deficientOrders: 2,
  file: 'app/public/evidence/idempotency-check.json' }));
