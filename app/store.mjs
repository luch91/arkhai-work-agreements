import { assert } from './domain.mjs';
import { sha256 } from '../src/evidence.mjs';

const head = 'SELECT e.snapshot FROM agreement_heads h JOIN agreement_events e ON e.agreement_id = h.id AND e.revision = h.revision';

export async function getAgreement(db, id) {
  const row = await db.prepare(`${head} WHERE h.id = ?`).bind(id).first();
  return row && JSON.parse(row.snapshot);
}

export async function listAgreements(db, actor) {
  const { results } = await db.prepare(`${head}
    WHERE h.payer = ? OR (h.fulfiller = ? AND json_extract(e.snapshot, '$.state') != 'draft')
    OR json_extract(e.snapshot, '$.oracle') = ? AND (json_extract(e.snapshot, '$.state') IN ('assessment_pending', 'manual_review', 'release_ready', 'arbitrated', 'settled')
      OR (json_extract(e.snapshot, '$.version.terms.settlementMode') = 'rejection-refund'
        AND json_extract(e.snapshot, '$.state') IN ('refund_ready', 'refund_claimed', 'refund_authorised', 'refunded')))
    ORDER BY h.updated_at DESC LIMIT 50`).bind(actor, actor, actor).all();
  return results.map(row => JSON.parse(row.snapshot));
}

export async function history(db, agreement) {
  const { results } = await db.prepare(`SELECT revision, actor, action, request_key, request_hash, created_at
    FROM agreement_events WHERE agreement_id = ? ORDER BY revision`).bind(agreement.id).all();
  return results;
}

export async function replay(db, actor, key, digest) {
  const existing = await db.prepare('SELECT request_hash, snapshot FROM agreement_events WHERE actor = ? AND request_key = ?')
    .bind(actor, key).first();
  if (!existing) return null;
  assert(existing.request_hash === digest, 409, 'This idempotency key is bound to a different request.');
  return JSON.parse(existing.snapshot);
}

export function requestHash(path, payload) {
  return sha256(JSON.stringify({ path, payload }));
}

export async function append(db, state, actor, action, key, digest, now) {
  const result = await db.prepare(`INSERT OR IGNORE INTO agreement_events
      (agreement_id, revision, actor, action, request_key, request_hash, created_at, snapshot)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?
    WHERE COALESCE((SELECT revision FROM agreement_heads WHERE id = ?), 0) = ?`)
    .bind(state.id, state.revision, actor, action, key, digest, now, JSON.stringify(state), state.id, state.revision - 1)
    .run();
  if (result.meta.changes) return state;
  const previous = await replay(db, actor, key, digest);
  assert(previous, 409, 'This agreement changed. Reload it before trying the action again.');
  return previous;
}

export async function getJobs(db, id) {
  const { results } = await db.prepare(`SELECT id, kind, status, tx_hash, receipt, attempts, last_error, json_extract(intent, '$.from') AS signer
    FROM jobs WHERE agreement_id = ? ORDER BY rowid`).bind(id).all();
  return results.map(row => ({ ...row, receipt: row.receipt ? JSON.parse(row.receipt) : null }));
}
