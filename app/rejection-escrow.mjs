import { encodeAbiParameters, parseAbiParameters } from 'viem';
import { assert, disputeEvidenceBinding, HASH } from './domain.mjs';

// Sepolia addresses from the pinned Alkahest 0.7.2 deployment manifest.
export const rejectionArbiters = {
  all: '0x847F69d27E4F1A8a115aCa3F4358B079706dc9CE',
  any: '0xe968dFA581B8aBb94eC5F24d0b56163DE69511fD',
  recipient: '0xF1C9E20078A13816ACdDF3153e2eAaDd93Fd6E57',
  attester: '0x6CC4068d471E96A1669097918e18017f5764f72a',
};
const composition = parseAbiParameters('(address[] arbiters,bytes[] demands)');
const address = parseAbiParameters('address');
const oracle = parseAbiParameters('(address oracle,bytes data)');
const branch = parseAbiParameters('string,bytes32');

export function rejectionEscrowDemand(agreement, contracts) {
  const { all, any, recipient, attester } = rejectionArbiters;
  const compose = (arbiters, demands) => encodeAbiParameters(composition, [{ arbiters, demands }]);
  const side = (wallet, data) => compose([recipient, attester, contracts.oracle], [
    encodeAbiParameters(address, [wallet]), encodeAbiParameters(address, [contracts.fulfilment]),
    encodeAbiParameters(oracle, [{ oracle: agreement.oracle, data }]),
  ]);
  const release = encodeAbiParameters(branch, ['thesmia:release:v1', agreement.version.hash]);
  const refund = encodeAbiParameters(branch, ['thesmia:reject-and-refund:v1', agreement.version.hash]);
  return { arbiter: any, release, refund, outer: compose([all, all], [side(agreement.fulfiller, release), side(agreement.payer, refund)]) };
}

export function rejectionClaim(agreement) {
  const { decision, dispute, escrow, fulfilment, version } = agreement;
  assert(version.terms.settlementMode === 'rejection-refund' && decision?.outcome === 'NOT_FULFILLED'
    && decision.chainId === 61997 && HASH.test(decision.txHash ?? '') && HASH.test(decision.inputHash ?? '')
    && HASH.test(escrow?.uid ?? '') && HASH.test(fulfilment?.uid ?? '')
    && HASH.test(dispute?.frozen?.hash ?? '') && decision.evidenceHash === dispute.frozen.hash
    && Object.entries(disputeEvidenceBinding(agreement)).every(([field, value]) => decision.binding?.[field] === value),
  409, 'A verified rejection bound to the active agreement is required.');
  return JSON.stringify({ agreementId: agreement.id, termsHash: version.hash, escrowUid: escrow.uid,
    fulfilmentUid: fulfilment.uid, evidenceHash: decision.evidenceHash, decisionHash: decision.txHash,
    inputHash: decision.inputHash, payer: agreement.payer });
}
