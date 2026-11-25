import { sha256, verifyDisputeEvidence } from './evidence.mjs';

export function bindCounselCase({ canonical, snapshotHash, expected, terms, fulfilment, evidenceReferences }) {
  const dispute = verifyDisputeEvidence(canonical, snapshotHash, expected);
  if (sha256(terms) !== dispute.termsHash || sha256(fulfilment) !== dispute.fulfilmentHash) {
    throw new Error('The agreement terms or fulfilment bytes do not match the frozen dispute.');
  }
  const references = new Set(dispute.evidence.filter(item => item.verificationStatus === 'verified')
    .map(item => item.reference));
  if (!Array.isArray(evidenceReferences) || evidenceReferences.length > 3
      || new Set(evidenceReferences).size !== evidenceReferences.length
      || evidenceReferences.some(url => typeof url !== 'string' || !url.startsWith('https://') || !references.has(url))) {
    throw new Error('Counsel evidence references must be distinct verified HTTPS entries from the snapshot.');
  }

  const demand = JSON.stringify({ agreementId: dispute.agreementId, version: dispute.agreementVersion,
    termsHash: dispute.termsHash, terms });
  const submission = JSON.stringify({ disputeId: dispute.disputeId, snapshotHash, fulfilmentHash: dispute.fulfilmentHash,
    fulfilment, objection: dispute.objection, response: dispute.response });
  if (Array.from(demand).length > 8000 || Array.from(submission).length > 8000) {
    throw new Error('The bound terms or fulfilment exceeds the Counsel supervisor text limit.');
  }

  return {
    chainId: 11155111,
    escrowUid: dispute.escrowUid,
    fulfillmentUid: dispute.fulfilmentUid,
    demand,
    fulfillment: submission,
    evidenceReferences: [...evidenceReferences],
    policyVersion: 'counsel-structured-2',
  };
}
