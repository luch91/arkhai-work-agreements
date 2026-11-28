import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { sha256 } from '../src/evidence.mjs';
import { disputeEvidenceBinding, verifyDisputeOpening } from '../app/domain.mjs';
import { verifyDisputeEvidence } from '../src/evidence.mjs';

const [snapshotPath] = process.argv.slice(2);
assert(snapshotPath, 'Pass a retained Wrangler JSON read of the current agreement snapshot.');
const [query] = JSON.parse(await readFile(snapshotPath, 'utf8'));
assert(query.success && query.results.length === 1);
const agreement = JSON.parse(query.results[0].snapshot);
verifyDisputeOpening(agreement);
const frozen = verifyDisputeEvidence(agreement.dispute.frozen.canonical, agreement.dispute.frozen.hash,
  disputeEvidenceBinding(agreement));
const directory = new URL('../app/public/evidence/archive/', import.meta.url);
await mkdir(directory, { recursive: true });
const items = [];
for (const item of frozen.evidence) {
  const original = agreement.evidence.find(record => record.id === item.id
    && record.reference === item.reference && record.contentHash === item.contentHash);
  assert.equal(original?.visibility, 'public', 'Never publish private evidence.');
  const url = new URL(item.reference);
  assert.equal(url.origin, 'https://raw.githubusercontent.com');
  const [, owner, repo, commit, ...parts] = url.pathname.split('/');
  assert.equal(`${owner}/${repo}`, 'luch91/arkhai-work-agreements');
  assert(/^[a-f0-9]{40}$/.test(commit));
  const path = parts.join('/');
  assert(path && !parts.includes('..'));
  const bytes = execFileSync('git', ['show', `${commit}:${path}`], { maxBuffer: 12000 });
  assert.equal(sha256(bytes), item.contentHash, 'Pinned Git bytes differ from the frozen digest.');
  const filename = `${item.contentHash.slice(2)}.txt`;
  await writeFile(new URL(filename, directory), bytes);
  items.push({ id: item.id, originalReference: item.reference, contentHash: item.contentHash,
    archivePath: `evidence/archive/${filename}`, bytes: bytes.length, commit, path,
    provenance: 'Exact bytes recovered from the existing pinned Git object; digest matched the immutable dispute.' });
}
const manifest = { schemaVersion: 1, archivedAt: new Date().toISOString(), agreementId: agreement.id,
  frozenHash: agreement.dispute.frozen.hash, openingHash: agreement.dispute.opening.hash,
  note: 'Availability copies only. Original submissions and canonical references remain unchanged. A matching digest does not establish truth or sufficiency.', items };
await writeFile(new URL('manifest.json', directory), JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({ agreementId: agreement.id, files: items.length, allFrozenHashesMatched: true }));
