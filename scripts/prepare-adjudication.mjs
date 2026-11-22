import { readFile } from 'node:fs/promises';
import { bindCounselCase } from '../src/adjudication-case.mjs';
import { sha256 } from '../src/evidence.mjs';
import profile from '../compat/studio-next/profiles/counsel-fee-profile.json' with { type: 'json' };
import preview from '../compat/studio-next/evidence/finalized-run.json' with { type: 'json' };

try {
  const [file, ...extra] = process.argv.slice(2);
  if (!file || extra.length) throw new Error('Usage: node scripts/prepare-adjudication.mjs <case.json>');
  const { id, version, terms, fulfilment, escrowUid, fulfilmentUid, dispute } = JSON.parse(await readFile(file, 'utf8'));
  const input = bindCounselCase({
    canonical: dispute.canonical,
    snapshotHash: dispute.hash,
    expected: {
      agreementId: id, agreementVersion: version, disputeId: dispute.id, termsHash: sha256(terms),
      fulfilmentHash: sha256(fulfilment), escrowUid, fulfilmentUid,
    },
    terms,
    fulfilment,
    evidenceReferences: dispute.references,
  });
  const canonicalInput = JSON.stringify(input);
  const inputHash = sha256(canonicalInput);
  const address = preview.transactions.find(transaction => transaction.id === 'counsel').address;
  console.log(JSON.stringify({
    id: `adjudicate-${inputHash.slice(2)}`,
    canonicalInput,
    inputHash,
    operation: {
      kind: 'write',
      address,
      functionName: 'evaluate',
      args: [inputHash, input.chainId, input.escrowUid, input.fulfillmentUid, input.demand,
        input.fulfillment, JSON.stringify(input.evidenceReferences), input.policyVersion],
      payableValue: '0',
    },
    profile,
  }, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
