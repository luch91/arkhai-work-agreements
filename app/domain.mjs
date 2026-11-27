import { isAddress, verifyMessage } from 'viem';
import { freezeDisputeEvidence, freezeDisputeOpening, sha256 } from '../src/evidence.mjs';

export const PAYMENT_CHAIN = 11155111;
export const USDC = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';
export const AMOUNT = '1000000';
export const HASH = /^0x[0-9a-f]{64}$/i;

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function assert(condition, status, message) {
  if (!condition) throw new RequestError(status, message);
}

export function wallet(value) {
  assert(typeof value === 'string' && isAddress(value), 422, 'Enter a valid Ethereum wallet address.');
  return value.toLowerCase();
}

function line(value, label, size = 1000) {
  assert(typeof value === 'string' && value.trim() && value.trim().length <= size, 422, `${label} is required and must fit within ${size} characters.`);
  return value.trim();
}

function list(values, label) {
  assert(Array.isArray(values) && values.length > 0 && values.length <= 8, 422, `Enter one to eight ${label}.`);
  return values.map(value => line(value, label, 240));
}

function timestamp(value) {
  const date = new Date(value);
  assert(typeof value === 'string' && Number.isFinite(date.valueOf()) && date.toISOString() === value, 422, 'Use a valid UTC timestamp.');
  return value;
}

export function draft(raw, now) {
  const deadline = timestamp(raw.deadline);
  const expiry = timestamp(raw.expiry);
  assert(deadline > now && expiry > deadline && Date.parse(expiry) % 1000 === 0, 422, 'Set a future deadline and a later whole-second escrow expiry.');
  assert(raw.settlementMode === undefined || raw.settlementMode === 'rejection-refund', 422, 'Select a supported settlement mode.');
  return {
    task: line(raw.task, 'Task', 900),
    deliverables: list(raw.deliverables, 'deliverables'),
    criteria: list(raw.criteria, 'acceptance criteria'),
    deadline,
    payment: { chainId: PAYMENT_CHAIN, token: USDC.toLowerCase(), amount: AMOUNT },
    evidenceRequirements: line(raw.evidenceRequirements, 'Evidence requirements', 700),
    disputeProcedure: line(raw.disputeProcedure, 'Dispute procedure', 700),
    expiry,
    ...(raw.settlementMode && { settlementMode: raw.settlementMode }),
    refundConditions: raw.settlementMode
      ? 'A verified final rejection enables an oracle-authorised return to the payer before expiry. The payer can also reclaim an uncollected escrow after expiry.'
      : 'The payer can reclaim an uncollected escrow after its expiry.',
  };
}

function version(agreement, input, now) {
  const terms = draft(input, now);
  const number = (agreement.version?.number ?? 0) + 1;
  const canonical = JSON.stringify({ agreementId: agreement.id, version: number, payer: agreement.payer,
    fulfiller: agreement.fulfiller, oracle: agreement.oracle, terms });
  assert(canonical.length <= 6200, 422, 'Shorten the terms to fit the adjudication input.');
  return { number, terms, canonical, hash: sha256(canonical) };
}

export function createAgreement(id, payer, oracle, raw, now) {
  const fulfiller = wallet(raw.fulfiller);
  assert(new Set([payer, fulfiller, oracle]).size === 3, 422, 'The payer, fulfiller and oracle must use distinct wallets.');
  const agreement = { id, payer, fulfiller, oracle, state: 'draft', evidence: [], revision: 1 };
  return { ...agreement, version: version(agreement, raw, now) };
}

export function termsMessage(origin, agreement, role) {
  return `Arkhai Work Agreements\nOrigin: ${origin}\nAction: ${role === 'payer' ? 'propose' : 'accept'}\nAgreement: ${agreement.id}\nVersion: ${agreement.version.number}\nTerms SHA-256: ${agreement.version.hash}\nWallet: ${agreement[role]}`;
}

export function reviewMessage(origin, agreement) {
  return `Arkhai Work Agreements\nOrigin: ${origin}\nAction: accept fulfilment\nAgreement: ${agreement.id}\nTerms SHA-256: ${agreement.version.hash}\nFulfilment SHA-256: ${agreement.fulfilment.hash}\nEscrow: ${agreement.escrow.uid}`;
}

async function signature(address, message, value) {
  assert(typeof value === 'string' && /^0x[0-9a-f]{130}$/i.test(value), 422, 'A wallet signature is required.');
  const valid = await verifyMessage({ address, message, signature: value }).catch(() => false);
  assert(valid, 403, 'The signature does not match the required wallet and agreement version.');
}

function requireAction(agreement, actor, role, states) {
  assert(agreement[role] === actor, 403, `This action requires the ${role} wallet.`);
  assert(states.includes(agreement.state), 409, 'This action is unavailable in the current agreement state.');
}

export function disputeEvidenceBinding({ id, version, escrow, fulfilment, dispute }) {
  return { agreementId: id, agreementVersion: version.number, termsHash: version.hash,
    escrowUid: escrow.uid, fulfilmentUid: fulfilment.uid, fulfilmentHash: fulfilment.hash,
    disputeId: dispute.id, openingHash: dispute.opening?.hash };
}

export function verifyDisputeOpening(agreement) {
  const { dispute, evidence } = agreement;
  if (!dispute.opening) return;
  const opening = freezeDisputeOpening({ ...disputeEvidenceBinding(agreement),
    objection: dispute.objection, openedAt: dispute.openedAt, evidence });
  assert(opening.hash === dispute.opening.hash && opening.canonical === dispute.opening.canonical,
    422, 'Evidence no longer matches the dispute opening.');
}

export async function changeAgreement(agreement, actor, action, input, { origin, now }) {
  const { queuedJob: previousJob, ...current } = agreement;
  const next = { ...current, revision: agreement.revision + 1 };
  switch (action) {
    case 'revise':
      requireAction(agreement, actor, 'payer', ['draft', 'proposed', 'declined']);
      return { ...next, state: 'draft', version: version(agreement, input, now), signatures: null };
    case 'propose':
      requireAction(agreement, actor, 'payer', ['draft']);
      assert(agreement.version.terms.deadline > now, 409, 'Revise the elapsed deadline before proposing.');
      await signature(actor, termsMessage(origin, agreement, 'payer'), input.signature);
      return { ...next, state: 'proposed', signatures: { payer: input.signature, proposedAt: now } };
    case 'accept':
      requireAction(agreement, actor, 'fulfiller', ['proposed']);
      assert(agreement.version.terms.deadline > now, 409, 'The proposal deadline has passed.');
      await signature(actor, termsMessage(origin, agreement, 'fulfiller'), input.signature);
      return { ...next, state: 'accepted', signatures: { ...agreement.signatures, fulfiller: input.signature, acceptedAt: now } };
    case 'decline':
      requireAction(agreement, actor, 'fulfiller', ['proposed']);
      return { ...next, state: 'declined' };
    case 'fulfil':
      requireAction(agreement, actor, 'fulfiller', ['funded']);
      assert(agreement.version.terms.expiry > now, 409, 'This escrow has expired.');
      {
        const statement = line(input.statement, 'Completion statement', 1600);
        const deliverables = list(input.deliverables, 'deliverable references');
        const canonical = JSON.stringify({ agreementId: agreement.id, termsHash: agreement.version.hash, statement, deliverables });
        return { ...next, state: 'fulfilment_pending', fulfilment: { statement, deliverables, submittedAt: now, canonical, hash: sha256(canonical) } };
      }
    case 'evidence':
      assert(['fulfilment_pending', 'under_review'].includes(agreement.state), 409, 'The evidence snapshot is closed.');
      assert(agreement.evidence.length < 24, 409, 'This agreement already has 24 evidence items.');
      assert(!agreement.evidence.some(item => item.id === input.record.id), 409, 'This evidence item is already recorded.');
      if (input.supersedes) {
        const previous = agreement.evidence.find(item => item.id === input.supersedes);
        assert(previous?.submittedBy === actor && !previous.supersededBy, 422, 'Select an active evidence record that you submitted.');
        return { ...next, evidence: [...agreement.evidence.map(item => item.id === previous.id
          ? { ...item, supersededBy: input.record.id } : item), { ...input.record, supersedes: previous.id }] };
      }
      return { ...next, evidence: [...agreement.evidence, input.record] };
    case 'accept-work':
      requireAction(agreement, actor, 'payer', ['under_review']);
      assert(agreement.version.terms.expiry > now, 409, 'This escrow has expired.');
      await signature(actor, reviewMessage(origin, agreement), input.signature);
      return { ...next, state: 'release_ready', acceptance: { signature: input.signature, wallet: actor, at: now } };
    case 'dispute': {
      requireAction(agreement, actor, 'payer', ['under_review']);
      assert(agreement.version.terms.expiry > now, 409, 'This escrow has expired.');
      const dispute = { id: crypto.randomUUID(), objection: line(input.objection, 'Objection', 1400), openedAt: now };
      const opening = freezeDisputeOpening({ ...disputeEvidenceBinding({ ...agreement, dispute }),
        objection: dispute.objection, openedAt: dispute.openedAt, evidence: agreement.evidence });
      return { ...next, state: 'disputed', dispute: { ...dispute, opening } };
    }
    case 'respond': {
      requireAction(agreement, actor, 'fulfiller', ['disputed']);
      verifyDisputeOpening(agreement);
      const response = line(input.response, 'Response', 1200);
      const frozen = freezeDisputeEvidence({
        ...disputeEvidenceBinding(agreement), objection: agreement.dispute.objection, response,
        evidence: agreement.evidence.filter(item => item.commitSha && !item.supersededBy),
      });
      return { ...next, state: 'assessment_pending', dispute: { ...agreement.dispute, response, frozen,
        privateEvidenceHash: sha256(JSON.stringify(agreement.evidence)) },
        queuedJob: { id: `${agreement.id}.assessment`, kind: 'assessment', intent: { hash: frozen.hash } } };
    }
    case 'retry-adjudication': {
      requireAction(agreement, actor, 'oracle', ['manual_review']);
      assert(agreement.decision?.outcome === 'INDETERMINATE' && HASH.test(agreement.decision.txHash ?? ''),
        409, 'Only a verified indeterminate decision can enter structured adjudication recovery.');
      assert(input.previousDecisionTxHash?.toLowerCase() === agreement.decision.txHash.toLowerCase(),
        409, 'Confirm the exact prior decision transaction before retrying adjudication.');
      const history = [...(agreement.decisionHistory ?? []), agreement.decision];
      const attempt = history.length + 1;
      return { ...next, state: 'assessment_pending', decisionHistory: history, decision: null,
        queuedJob: { id: `${agreement.id}.assessment.${attempt}`, kind: 'assessment', intent: {
          hash: agreement.dispute.frozen.hash, phase: 'counsel', receipts: agreement.decision.assessments,
          retryOf: agreement.decision.txHash,
        } } };
    }
    default:
      throw new RequestError(404, 'Unknown agreement action.');
  }
}
