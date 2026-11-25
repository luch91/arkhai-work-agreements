import { sha256 } from '../src/evidence.mjs';
import { assert } from './domain.mjs';

const PIN = /^[a-f0-9]{40}$/;
const GITHUB_PART = /^[A-Za-z0-9_.-]{1,100}$/;
const SOURCE_TYPES = new Set(['source', 'pull-request', 'ci-run', 'test-report', 'staging', 'statement']);

function ghLocator(input) {
  assert(typeof input.repository === 'string', 422, 'Enter the GitHub owner and repository.');
  const [owner, repo, ...extra] = input.repository.split('/');
  assert(!extra.length && [owner, repo].every(value => value && GITHUB_PART.test(value) && value !== '.' && value !== '..'),
    422, 'Enter the GitHub owner and repository.');
  assert(PIN.test(input.commitSha ?? ''), 422, 'Provide the full lowercase commit SHA.');
  return { owner, repo };
}

export async function intakeEvidence(env, agreement, actor, input, now) {
  const id = crypto.randomUUID();
  assert(SOURCE_TYPES.has(input.type), 422, 'Select an evidence type.');
  if (typeof input.content === 'string') {
    assert(env.EVIDENCE, 503, 'Private evidence storage is unavailable.');
    assert(input.content.length <= 350_000 && /^[A-Za-z0-9+/]*={0,2}$/.test(input.content), 422, 'Provide a base64 file up to 256 KiB.');
    let bytes;
    try { bytes = Uint8Array.from(atob(input.content), value => value.charCodeAt(0)); }
    catch { assert(false, 422, 'The evidence file is not valid base64.'); }
    assert(bytes.length > 0 && bytes.length <= 262144, 422, 'The evidence file must be between 1 byte and 256 KiB.');
    const contentHash = sha256(bytes);
    const key = `${agreement.id}/${contentHash.slice(2)}`;
    await env.EVIDENCE.put(key, bytes, { httpMetadata: { contentType: 'application/octet-stream' } });
    return { id, type: input.type, agreementId: agreement.id, fulfilmentHash: agreement.fulfilment.hash, visibility: 'private',
      reference: key, mediaType: 'application/octet-stream', contentHash, submittedBy: actor, submittedAt: now,
      source: typeof input.filename === 'string' ? input.filename.slice(0, 180) : 'Private upload',
      verificationStatus: 'verified', provenance: 'Bytes received from the authenticated submitter' };
  }

  const { owner, repo } = ghLocator(input);
  const root = `https://api.github.com/repos/${owner}/${repo}`;
  let reference;
  if (input.type === 'pull-request' || input.type === 'ci-run') {
    assert(/^\d{1,16}$/.test(input.number ?? ''), 422, 'Enter the pull request number or CI run ID.');
    reference = input.type === 'pull-request' ? `${root}/pulls/${input.number}` : `${root}/actions/runs/${input.number}`;
  } else {
    assert(typeof input.path === 'string' && input.path.length <= 220, 422, 'Enter a pinned repository file path.');
    const parts = input.path.split('/');
    assert(parts.every(part => part && part !== '..' && part !== '.'), 422, 'Enter a repository-relative file path.');
    reference = `https://raw.githubusercontent.com/${owner}/${repo}/${input.commitSha}/${parts.map(encodeURIComponent).join('/')}`;
  }
  let contentHash = null;
  let verificationStatus = 'unavailable';
  const mediaType = reference.startsWith(root) ? 'application/json' : 'text/plain';
  let provenance = 'Source could not be retrieved and verified';
  try {
    const response = await fetch(reference, { headers: { 'user-agent': 'arkhai-work-agreements' }, redirect: 'follow',
      signal: AbortSignal.timeout(7000) });
    assert(response.ok, 422, 'Evidence could not be retrieved.');
    const bytes = await boundedBytes(response, 262144);
    if (reference.startsWith(root)) {
      const observed = JSON.parse(new TextDecoder().decode(bytes));
      assert((input.type === 'pull-request' ? observed.head?.sha : observed.head_sha) === input.commitSha,
        422, 'The source does not match the pinned commit.');
      provenance = 'Verified GitHub metadata for the submitted commit';
    } else {
      provenance = 'Retrieved immutable GitHub file bytes';
    }
    contentHash = sha256(bytes);
    verificationStatus = 'verified';
  } catch {
    // An unavailable or mismatched source remains visible for manual review.
  }
  return { id, type: input.type, agreementId: agreement.id, fulfilmentHash: agreement.fulfilment.hash, visibility: 'public',
    reference, mediaType, contentHash, submittedBy: actor, submittedAt: now, source: `${owner}/${repo}`, commitSha: input.commitSha,
    verificationStatus, provenance };
}

export async function boundedBytes(message, limit) {
  const reader = message.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > limit) {
      await reader.cancel();
      assert(false, 413, 'The request or evidence exceeds its size limit.');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
