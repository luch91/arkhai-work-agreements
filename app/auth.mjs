import { verifyMessage } from 'viem';
import { sha256 } from '../src/evidence.mjs';
import { assert, wallet } from './domain.mjs';

export async function challenge(db, origin, address) {
  const owner = wallet(address);
  const id = crypto.randomUUID();
  const expiresAt = Date.now() + 300_000;
  const message = `Arkhai Work Agreements\nOrigin: ${origin}\nAction: sign in\nWallet: ${owner}\nNonce: ${id}\nExpires: ${new Date(expiresAt).toISOString()}`;
  await db.prepare('INSERT INTO challenges VALUES (?, ?, ?, ?)').bind(id, owner, message, expiresAt).run();
  return { id, message };
}

export async function signIn(db, input) {
  assert(typeof input.id === 'string' && /^0x[0-9a-f]{130}$/i.test(input.signature ?? ''), 422, 'A challenge and signature are required.');
  const row = await db.prepare('SELECT * FROM challenges WHERE id = ? AND expires_at > ?')
    .bind(input.id, Date.now()).first();
  assert(row, 401, 'Request a new sign-in challenge.');
  const valid = await verifyMessage({ address: row.wallet, message: row.message, signature: input.signature }).catch(() => false);
  assert(valid, 403, 'The signer does not match the requested wallet.');
  const consumed = await db.prepare('DELETE FROM challenges WHERE id = ? AND expires_at > ? RETURNING id')
    .bind(row.id, Date.now()).first();
  assert(consumed, 401, 'The sign-in challenge has already been used.');
  const id = `agent:${row.wallet}`;
  const now = Date.now();
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO agents VALUES (?, ?, ?)').bind(id, row.wallet, new Date(now).toISOString()),
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').bind(sha256(token), id, now + 3_600_000),
    db.prepare('INSERT INTO authentication_events VALUES (?, ?, ?)').bind(row.id, id, new Date(now).toISOString()),
  ]);
  return { id, wallet: row.wallet, token };
}

export async function identity(db, request) {
  const bearer = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization') ?? '');
  assert(bearer, 401, 'Sign in with your wallet.');
  const agent = await db.prepare(`SELECT agents.id, agents.wallet FROM agents
    JOIN sessions ON agents.id = sessions.agent_id WHERE sessions.digest = ? AND sessions.expires_at > ?`)
    .bind(sha256(bearer[1]), Date.now()).first();
  assert(agent, 401, 'Your session has expired. Sign in again.');
  return agent;
}
