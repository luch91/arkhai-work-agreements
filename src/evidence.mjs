import { createHash } from 'node:crypto';

const SHA256 = /^0x[0-9a-f]{64}$/;
const COMMIT_SHA = /^[0-9a-f]{40}$/;
const EVIDENCE_STATUSES = new Set(['verified', 'unverified', 'unavailable']);

function requiredText(value, name) {
  if (typeof value !== 'string' || value.trim().length === 0 || value !== value.trim()) {
    throw new TypeError(`${name} must be non-empty text without surrounding whitespace.`);
  }
  return value;
}

function digest(value, name) {
  if (typeof value !== 'string' || !SHA256.test(value)) {
    throw new TypeError(`${name} must be a lowercase 32-byte hexadecimal value.`);
  }
  return value;
}

function timestamp(value) {
  const date = new Date(value);
  if (typeof value !== 'string' || !Number.isFinite(date.valueOf()) || date.toISOString() !== value) {
    throw new TypeError('Evidence timestamps must be UTC ISO 8601 with milliseconds.');
  }
  return value;
}

export function sha256(bytes) {
  return `0x${createHash('sha256').update(bytes).digest('hex')}`;
}

function evidenceItem(item) {
  if (!EVIDENCE_STATUSES.has(item.verificationStatus)) {
    throw new TypeError('Evidence must have a recognised verification status.');
  }
  if (!COMMIT_SHA.test(item.commitSha ?? '')) {
    throw new TypeError('Evidence must identify a full lowercase Git commit SHA.');
  }
  if ((item.verificationStatus === 'unavailable') !== (item.contentHash === null)) {
    throw new TypeError('A null content hash is required only for unavailable evidence.');
  }

  return {
    id: requiredText(item.id, 'Evidence ID'),
    reference: requiredText(item.reference, 'Evidence reference'),
    mediaType: requiredText(item.mediaType, 'Evidence media type'),
    contentHash: item.contentHash === null ? null : digest(item.contentHash, 'Evidence content hash'),
    submittedBy: requiredText(item.submittedBy, 'Evidence submitter'),
    submittedAt: timestamp(item.submittedAt),
    source: requiredText(item.source, 'Evidence source'),
    commitSha: item.commitSha,
    verificationStatus: item.verificationStatus,
  };
}

function binding(input) {
  if (!Number.isSafeInteger(input.agreementVersion) || input.agreementVersion < 1) {
    throw new TypeError('Agreement version must be a positive integer.');
  }
  return {
    agreementId: requiredText(input.agreementId, 'Agreement ID'),
    agreementVersion: input.agreementVersion,
    termsHash: digest(input.termsHash, 'Terms hash'),
    escrowUid: digest(input.escrowUid, 'Escrow UID'),
    fulfilmentUid: digest(input.fulfilmentUid, 'Fulfilment UID'),
    fulfilmentHash: digest(input.fulfilmentHash, 'Fulfilment hash'),
  };
}

export function freezeDisputeOpening(input) {
  if (!Array.isArray(input.evidence)) throw new TypeError('Evidence must be an array.');
  const canonical = JSON.stringify({
    schemaVersion: 1,
    ...binding(input),
    disputeId: requiredText(input.disputeId, 'Dispute ID'),
    objection: requiredText(input.objection, 'Objection'),
    openedAt: timestamp(input.openedAt),
    evidenceHash: sha256(JSON.stringify(input.evidence)),
  });
  return Object.freeze({ canonical, hash: sha256(canonical) });
}

export function freezeDisputeEvidence(input) {
  if (!Array.isArray(input.evidence)) {
    throw new TypeError('Evidence must be an array.');
  }
  const evidence = input.evidence.map(evidenceItem);
  evidence.sort((left, right) => left.id < right.id ? -1 : Number(left.id > right.id));
  if (new Set(evidence.map(item => item.id)).size !== evidence.length) {
    throw new TypeError('Evidence IDs must be unique within a snapshot.');
  }

  const linked = input.openingHash !== undefined;
  const canonical = JSON.stringify({
    schemaVersion: linked ? 2 : 1,
    ...binding(input),
    disputeId: requiredText(input.disputeId, 'Dispute ID'),
    objection: requiredText(input.objection, 'Objection'),
    ...(linked && { openingHash: digest(input.openingHash, 'Dispute opening hash') }),
    response: requiredText(input.response, 'Counterparty response'),
    evidence,
  });
  return Object.freeze({ canonical, hash: sha256(canonical) });
}

export function verifyDisputeEvidence(canonical, expectedHash, expected) {
  const rebuilt = freezeDisputeEvidence(JSON.parse(canonical));
  if (rebuilt.canonical !== canonical || rebuilt.hash !== digest(expectedHash, 'Expected snapshot hash')) {
    throw new Error('Evidence snapshot bytes or digest do not match.');
  }
  const stored = JSON.parse(rebuilt.canonical);
  for (const [field, value] of Object.entries(binding(expected))) {
    if (stored[field] !== value) throw new Error(`Evidence snapshot has the wrong ${field}.`);
  }
  if (stored.disputeId !== requiredText(expected.disputeId, 'Dispute ID')) {
    throw new Error('Evidence snapshot has the wrong disputeId.');
  }
  if (stored.openingHash !== expected.openingHash) throw new Error('Evidence snapshot has the wrong openingHash.');
  return stored;
}
