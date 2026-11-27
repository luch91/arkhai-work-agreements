import { advanceAssessment } from './assessment.mjs';
import { RequestError } from './domain.mjs';
import { paymentIntent, verifyPayment } from './payment.mjs';
import { append, getAgreement, replay, requestHash } from './store.mjs';

const paymentStates = {
  approve: 'token_approved', fund: 'funded', fulfilment: 'under_review',
  arbitrate: 'arbitrated', collect: 'settled', refund: 'refunded',
  'refund-claim': 'refund_claimed', 'authorise-refund': 'refund_authorised', 'refund-on-rejection': 'refunded',
};
const SYSTEM = 'system:verifier';

async function project(db, agreement, job, receipt, state, patch) {
  const requestKey = `verified:${job.id}`;
  const digest = requestHash(requestKey, receipt);
  if (await replay(db, SYSTEM, requestKey, digest)) return;
  const { queuedJob, ...current } = agreement;
  const now = new Date().toISOString();
  await append(db, { ...current, ...patch, state, revision: current.revision + 1 },
    SYSTEM, `verified:${job.kind}`, requestKey, digest, now);
}

async function verifyReservedPayment(env, agreement, job, paymentVerifier) {
  const intent = JSON.parse(job.intent);
  const replayKey = `verified:${job.id}`;
  const existing = await env.DB.prepare('SELECT action, snapshot FROM agreement_events WHERE actor = ? AND request_key = ?')
    .bind(SYSTEM, replayKey).first();
  if (existing) return JSON.parse(existing.snapshot).paymentReceipts[intent.step];
  const current = paymentIntent(agreement, intent.from, intent.step);
  if (current.data !== intent.data || current.to !== intent.to) throw new RequestError(422, 'The reserved payment no longer matches this state.');
  const receipt = await paymentVerifier(env, agreement, intent, job.tx_hash);
  if (!receipt || receipt.reverted) return receipt;
  const patch = { paymentReceipts: { ...agreement.paymentReceipts, [intent.step]: receipt } };
  if (intent.step === 'fund') patch.escrow = receipt;
  if (intent.step === 'fulfilment') patch.fulfilment = { ...agreement.fulfilment, uid: receipt.uid };
  if (intent.step === 'refund-claim') patch.refundClaim = receipt;
  if (['refund', 'collect', 'refund-on-rejection'].includes(intent.step)) patch.settlement = receipt;
  await project(env.DB, agreement, job, receipt, paymentStates[intent.step], patch);
  return receipt;
}

async function perform(env, job, lease, dependencies) {
  const db = env.DB;
  const agreement = await getAgreement(db, job.agreement_id);
  const update = (status, error, time) => db.prepare(`UPDATE jobs SET status = ?, last_error = ?, lease = NULL, next_at = ?
    WHERE id = ? AND lease = ?`).bind(status, error, time, job.id, lease).run();
  const complete = receipt => db.prepare(`UPDATE jobs SET status = 'verified', receipt = ?, lease = NULL, last_error = NULL
    WHERE id = ? AND lease = ?`).bind(JSON.stringify(receipt), job.id, lease).run();
  const retry = (message, minimum = 15_000) => update('retry', message, Date.now() + Math.max(minimum, Math.min(300_000, 1000 * 2 ** Math.min(job.attempts, 8))));
  try {
    if (job.kind.startsWith('payment:')) {
      const result = await verifyReservedPayment(env, agreement, job, dependencies.paymentVerifier);
      if (result?.reverted) {
        return db.prepare(`UPDATE jobs SET status = 'blocked', receipt = ?, last_error = ?, lease = NULL
          WHERE id = ? AND lease = ?`).bind(JSON.stringify(result), 'Finalized revert. A new attempt can be reserved.', job.id, lease).run();
      }
      if (result) return await complete(result);
      return retry('Awaiting transaction finality.');
    }
    if (job.kind !== 'assessment') return update('blocked', 'Unknown job kind.', 0);
    if (agreement.decision) return await complete(agreement.decision);
    const result = await advanceAssessment(env, agreement, job, async state => {
      const saved = await db.prepare('UPDATE jobs SET intent = ? WHERE id = ? AND lease = ?')
        .bind(JSON.stringify(state), job.id, lease).run();
      return saved.meta.changes === 1;
    });
    if (result.terminal) {
      const decision = result.terminal;
      const state = { FULFILLED: 'release_ready', NOT_FULFILLED: 'refund_ready', INDETERMINATE: 'manual_review' }[decision.outcome];
      await project(db, agreement, job, decision, state, { decision });
      return await complete(decision);
    }
    if (result.next) {
      return db.prepare(`UPDATE jobs SET intent = ?, tx_hash = NULL, status = 'pending', lease = NULL, next_at = 0, last_error = NULL
        WHERE id = ? AND lease = ?`).bind(JSON.stringify(result.next), job.id, lease).run();
    }
    if (result.hash) {
      return db.prepare(`UPDATE jobs SET tx_hash = ?, status = 'pending', lease = NULL, next_at = ?, last_error = NULL
        WHERE id = ? AND lease = ?`).bind(result.hash, Date.now() + 15_000, job.id, lease).run();
    }
    if (result.recovery) return update('blocked', 'Find the reserved Studio-dev transaction in the authorised signer history before resuming.', 0);
    return result.configuration ? retry('Studio-dev signing credentials or fee authorisation are pending.', 60_000)
      : retry('Awaiting Studio-dev finality.');
  } catch (error) {
    if (error instanceof RequestError && error.status === 422) {
      if (job.kind === 'assessment' && agreement.state === 'assessment_pending') {
        const decision = { outcome: 'INDETERMINATE', reason: error.message, findings: [] };
        await project(db, agreement, job, decision, 'manual_review', { decision });
      }
      return update('blocked', error.message, 0);
    }
    return retry('A verification service is temporarily unavailable. The recorded transaction will be checked again.');
  }
}

export async function advanceJobs(env, agreementId = null, dependencies = { paymentVerifier: verifyPayment }) {
  const db = env.DB;
  const now = Date.now();
  const lease = crypto.randomUUID();
  const job = await db.prepare(`UPDATE jobs SET status = 'running', lease = ?, next_at = ?, attempts = attempts + 1
    WHERE id = (SELECT id FROM jobs WHERE status IN ('pending', 'retry', 'running') AND next_at <= ?
      AND (kind = 'assessment' OR tx_hash IS NOT NULL) AND (? IS NULL OR agreement_id = ?)
      ORDER BY next_at, id LIMIT 1) RETURNING *`)
    .bind(lease, now + 120_000, now, agreementId, agreementId).first();
  if (job) await perform(env, job, lease, dependencies);
}
