import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { privateKeyToAccount } from 'viem/accounts';

const [origin, id, actionsPath] = process.argv.slice(2);
assert(origin && /^[\da-f-]{36}$/i.test(id) && actionsPath,
  'Usage: agent-agreement-actions.mjs <origin> <agreement-id> <actions.json>');
const url = new URL(origin);
assert(url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)),
  'Use the trusted HTTPS workspace origin or a local Wrangler endpoint.');
const key = process.env.ARKHAI_AGENT_KEY;
assert(/^0x[\da-f]{64}$/i.test(key ?? ''), 'The protected agent credential is unavailable.');
const account = privateKeyToAccount(key);
const actor = account.address.toLowerCase();
const actions = JSON.parse(await readFile(actionsPath, 'utf8'));
assert(Array.isArray(actions) && actions.length > 0, 'The action file must contain a non-empty array.');

let token;
async function api(route, input, requestKey = crypto.randomUUID()) {
  const response = await fetch(new URL(`/api/${route}`, url), {
    redirect: 'error', signal: AbortSignal.timeout(30_000),
    ...(input !== undefined && { method: 'POST', body: JSON.stringify(input) }),
    headers: { ...(token && { authorization: `Bearer ${token}` }),
      ...(input !== undefined && { 'content-type': 'application/json', 'idempotency-key': requestKey }) },
  });
  const body = await response.json().catch(() => ({}));
  assert(response.ok, `Hosted API ${route} returned HTTP ${response.status}: ${body.error ?? 'unknown error'}`);
  return body;
}

const challenge = await api('auth/challenge', { wallet: actor });
({ token } = await api('auth/verify', { id: challenge.id,
  signature: await account.signMessage({ message: challenge.message }) }));
const before = await api(`agreements/${id}`);
assert([before.agreement.payer, before.agreement.fulfiller, before.agreement.oracle].includes(actor),
  'Protected signer is not a participant in this agreement.');

const results = [];
for (let index = 0; index < actions.length; index++) {
  const item = actions[index];
  assert(typeof item?.action === 'string' && item.input && typeof item.input === 'object', `Invalid action ${index + 1}.`);
  const requestKey = item.requestKey || `agent-${item.action}-${id}-${index + 1}`;
  const result = await api(`agreements/${id}/${item.action}`, item.input, requestKey);
  results.push({ action: item.action, revision: result.revision, state: result.state,
    evidenceCount: result.evidence?.length, snapshotHash: result.dispute?.frozen?.hash ?? null });
}
const after = await api(`agreements/${id}`);
console.log(JSON.stringify({ signer: actor, initialRevision: before.agreement.revision,
  finalRevision: after.agreement.revision, state: after.agreement.state, actions: results,
  evidence: after.agreement.evidence, dispute: after.agreement.dispute ?? null,
  jobs: after.jobs.filter(job => job.kind === 'assessment') }, null, 2));
