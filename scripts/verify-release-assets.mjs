import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const [immutableOrigin, output] = process.argv.slice(2);
assert(/^https:\/\/[a-f0-9]{8}\.thesmia\.pages\.dev$/.test(immutableOrigin ?? '') && output,
  'Usage: node scripts/verify-release-assets.mjs https://<deployment>.thesmia.pages.dev <report.json>');
const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const paths = ['index.html', 'style.css', 'workspace.mjs', 'wallet.mjs',
  'evidence/idempotency-check.json', 'evidence/review-and-ci.json', 'evidence/ci-check.txt'];
try {
  const archive = JSON.parse(await readFile(new URL('../app/public/evidence/archive/manifest.json', import.meta.url), 'utf8'));
  paths.push('evidence/archive/manifest.json', ...archive.items.map(item => item.archivePath));
} catch (error) { if (error.code !== 'ENOENT') throw error; }
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const results = await Promise.allSettled(paths.map(async path => {
  const local = await readFile(new URL(`../app/public/${path}`, import.meta.url));
  const committed = execFileSync('git', ['show', `${sourceCommit}:app/public/${path}`], { maxBuffer: 1024 * 1024 });
  assert(local.equals(committed), `Uncommitted release bytes: ${path}`);
  const checks = [];
  for (const origin of ['https://thesmia.pages.dev', immutableOrigin]) {
    const url = `${origin}/${path === 'index.html' ? '' : path}`;
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
    assert.equal(response.status, 200, `Release asset unavailable: ${url}`);
    const remote = Buffer.from(await response.arrayBuffer());
    assert(remote.equals(committed), `Served bytes differ from ${sourceCommit}: ${url}`);
    checks.push({ url, status: response.status, sha256: digest(remote), bytes: remote.length });
  }
  return { path, sourceSha256: digest(committed), checks };
}));
const failures = results.filter(result => result.status === 'rejected');
if (failures.length) throw new AggregateError(failures.map(result => result.reason), 'Release identity verification failed.');
const report = { checkedAt: new Date().toISOString(), sourceCommit, immutableOrigin,
  assets: results.map(result => result.value), status: 'verified' };
await writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ sourceCommit, immutableOrigin, assets: paths.length, origins: 2, status: report.status }));
