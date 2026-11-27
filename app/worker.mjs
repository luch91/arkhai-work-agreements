import { challenge, identity, signIn } from './auth.mjs';
import { assert, changeAgreement, createAgreement, HASH, RequestError, reviewMessage, termsMessage, wallet } from './domain.mjs';
import { boundedBytes, intakeEvidence } from './evidence-intake.mjs';
import { advanceJobs } from './jobs.mjs';
import { paymentIntent, quotePayment } from './payment.mjs';
import { append, getAgreement, getJobs, history, listAgreements, replay, requestHash } from './store.mjs';
import { sha256 } from '../src/evidence.mjs';

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

function correlated(response, requestId) {
  const headers = new Headers(response.headers);
  headers.set('x-request-id', requestId);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function body(request) {
  assert(request.headers.get('content-type')?.startsWith('application/json'), 415, 'Send a JSON request.');
  const bytes = await boundedBytes(request, 400_000);
  let result;
  try { result = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new RequestError(400, 'The JSON request is invalid.'); }
  assert(result && typeof result === 'object' && !Array.isArray(result), 400, 'Send a JSON object.');
  return result;
}

function participant(agreement, actor, allowOracle = false) {
  assert(agreement && (agreement.payer === actor || (agreement.fulfiller === actor && agreement.state !== 'draft')
    || (allowOracle && agreement.oracle === actor
      && (['assessment_pending', 'manual_review', 'release_ready', 'arbitrated', 'settled'].includes(agreement.state)
        || (agreement.version.terms.settlementMode === 'rejection-refund'
          && ['refund_ready', 'refund_claimed', 'refund_authorised', 'refunded'].includes(agreement.state))))),
  404, 'Agreement not found.');
}

function requestKey(request) {
  const key = request.headers.get('idempotency-key');
  assert(typeof key === 'string' && /^[a-zA-Z0-9_-]{12,80}$/.test(key), 422, 'Send a unique Idempotency-Key header.');
  return key;
}

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.split('/').filter(Boolean);
  const method = request.method;
  const [, resource, id, action, step] = path;
  if (path[0] !== 'api') return env.ASSETS.fetch(request);
  if (resource === 'health' && method === 'GET') {
    const check = await env.DB.prepare('SELECT 1 AS ready FROM agents LIMIT 1').all();
    return json({ ready: check.success, paymentChainId: 11155111, decisionChainId: 61997 });
  }
  assert(!request.headers.has('origin') || request.headers.get('origin') === url.origin, 403, 'Use the application origin.');
  if (resource === 'auth' && method === 'POST') {
    const input = await body(request);
    if (id === 'challenge') return json(await challenge(env.DB, url.origin, input.wallet));
    if (id === 'verify') return json(await signIn(env.DB, input));
  }

  const agent = await identity(env.DB, request);
  const actor = agent.wallet;
  if (resource === 'me' && method === 'GET') return json(agent);
  assert(resource === 'agreements', 404, 'Route not found.');
  if (method === 'GET' && !id) return json(await listAgreements(env.DB, actor));

  const agreement = id ? await getAgreement(env.DB, id) : null;
  if (id) participant(agreement, actor, action !== 'file');
  if (method === 'GET' && id) {
    if (!action) return json({ agreement, jobs: await getJobs(env.DB, id), events: await history(env.DB, agreement) });
    if (action === 'messages') {
      const messages = {};
      if (actor === agreement.payer && agreement.state === 'draft') messages.propose = termsMessage(url.origin, agreement, 'payer');
      if (actor === agreement.fulfiller && agreement.state === 'proposed') messages.accept = termsMessage(url.origin, agreement, 'fulfiller');
      if (actor === agreement.payer && agreement.state === 'under_review') messages['accept-work'] = reviewMessage(url.origin, agreement);
      return json(messages);
    }
    if (action === 'file') {
      const file = agreement.evidence.find(item => item.id === step && item.visibility === 'private');
      assert(file && env.EVIDENCE, 404, 'File not found.');
      const object = await env.EVIDENCE.get(file.reference);
      assert(object, 404, 'File not found.');
      const bytes = await object.arrayBuffer();
      assert(sha256(new Uint8Array(bytes)) === file.contentHash, 409, 'The stored file failed its integrity check.');
      return new Response(bytes, { headers: { 'content-type': 'application/octet-stream',
        'content-disposition': 'attachment', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } });
    }
  }

  assert(method === 'POST', 405, 'Method not allowed.');
  const input = await body(request);
  const now = new Date().toISOString();

  if (action === 'track') {
    assert(HASH.test(input.hash ?? '') && typeof step === 'string', 422, 'Enter a transaction hash.');
    const job = await env.DB.prepare('SELECT status, tx_hash, intent FROM jobs WHERE id = ? AND agreement_id = ?')
      .bind(step, id).first();
    assert(job && JSON.parse(job.intent).from === actor, 404, 'Transaction reservation not found.');
    const normalized = input.hash.toLowerCase();
    if (job.tx_hash) {
      assert(job.tx_hash === normalized, 409, 'This reservation already has a different transaction hash.');
    } else {
      const result = await env.DB.prepare('UPDATE OR IGNORE jobs SET tx_hash = ? WHERE id = ? AND tx_hash IS NULL AND status = ?')
        .bind(normalized, step, 'pending').run();
      if (result.meta.changes !== 1) {
        const row = await env.DB.prepare('SELECT tx_hash FROM jobs WHERE id = ?').bind(step).first();
        assert(row?.tx_hash === normalized, 409, 'This hash is already tracked or the reservation changed.');
      }
    }
    ctx.waitUntil(advanceJobs(env, id));
    return json({ jobId: step, hash: normalized }, 202);
  }

  if (action === 'poll') {
    ctx.waitUntil(advanceJobs(env, id));
    return json({ queued: true }, 202);
  }

  if (action === 'resume-assessment') {
    assert(actor === agreement.oracle && agreement.state === 'assessment_pending', 403, 'The agreement oracle must recover this assessment.');
    assert(HASH.test(input.hash ?? ''), 422, 'Enter the Studio-dev transaction hash from the authorised signer history.');
    const hash = input.hash.toLowerCase();
    const result = await env.DB.prepare(`UPDATE OR IGNORE jobs SET tx_hash = ?, status = 'pending', next_at = 0, last_error = NULL
      WHERE agreement_id = ? AND kind = 'assessment' AND status = 'blocked' AND tx_hash IS NULL
      AND json_extract(intent, '$.active') IS NOT NULL`).bind(hash, id).run();
    const tracked = await env.DB.prepare("SELECT tx_hash FROM jobs WHERE agreement_id = ? AND kind = 'assessment'").bind(id).first();
    assert(result.meta.changes === 1 || tracked?.tx_hash === hash, 409, 'This assessment has no matching recovery reservation.');
    ctx.waitUntil(advanceJobs(env, id));
    return json({ hash }, 202);
  }

  const key = requestKey(request);
  const digest = requestHash(url.pathname, input);
  const existing = await replay(env.DB, actor, key, digest);
  if (existing) return json(existing);

  if ((!id || action === 'revise') && input.settlementMode !== undefined) {
    assert(env.REJECTION_REFUND_ENABLED === 'true', 422, 'Rejection-enabled refunds are unavailable in this environment.');
  }

  if (!id) {
    assert(env.SEPOLIA_ORACLE_WALLET, 503, 'Configure a dedicated Sepolia oracle wallet first.');
    const created = createAgreement(crypto.randomUUID(), actor, wallet(env.SEPOLIA_ORACLE_WALLET), input, now);
    return json(await append(env.DB, created, actor, 'created', key, digest, now), 201);
  }

  let next;
  if (action === 'payment') {
    const intent = paymentIntent(agreement, actor, step);
    const existingJobs = await getJobs(env.DB, id);
    const previous = existingJobs.filter(job => job.kind === `payment:${step}`);
    assert(previous.every(job => job.receipt?.reverted === true), 409, 'A transaction is already reserved. Recover and track its hash.');
    const quote = await quotePayment(env, agreement, intent);
    next = { ...agreement, revision: agreement.revision + 1, queuedJob: {
      id: `${id}.${step}.${previous.length + 1}`, kind: `payment:${step}`, intent: quote,
    } };
  } else {
    participant(agreement, actor, action === 'retry-adjudication');
    if (action === 'evidence') {
      assert(['fulfilment_pending', 'under_review'].includes(agreement.state), 409, 'The evidence snapshot is closed.');
      input.record = await intakeEvidence(env, agreement, actor, input, now);
    }
    next = await changeAgreement(agreement, actor, action, input, { origin: url.origin, now });
  }
  const result = await append(env.DB, next, actor, action === 'payment' ? `reserved:${step}` : action, key, digest, now);
  if (result.queuedJob?.kind === 'assessment') ctx.waitUntil(advanceJobs(env, id));
  return json(result, result.queuedJob ? 202 : 200);
}

export default {
  async fetch(request, env, ctx) {
    const requestId = request.headers.get('cf-ray') || crypto.randomUUID();
    try { return correlated(await route(request, env, ctx), requestId); }
    catch (error) {
      if (error instanceof RequestError) return correlated(json({ error: error.message }, error.status), requestId);
      console.error(JSON.stringify({ event: 'agreement_request_failed', requestId, method: request.method,
        path: new URL(request.url).pathname, error: error.name }));
      return correlated(json({ error: 'The service could not complete the request. Reload and retry.' }, 500), requestId);
    }
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(Promise.all([
      advanceJobs(env),
      env.DB.batch([
        env.DB.prepare('DELETE FROM challenges WHERE expires_at <= ?').bind(Date.now()),
        env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(Date.now()),
      ]),
    ]));
  },
};
