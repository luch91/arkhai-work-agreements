import assert from 'node:assert/strict';
import { decodeAbiParameters, encodeAbiParameters, getAbiItem, isAddressEqual, parseAbi, parseEventLogs } from 'viem';
import escrowArtifact from './abi/alkahest-escrow.json' with { type: 'json' };
import oracleArtifact from './abi/alkahest-oracle.json' with { type: 'json' };
import fulfilmentArtifact from './abi/alkahest-fulfilment.json' with { type: 'json' };
import easArtifact from './abi/alkahest-eas.json' with { type: 'json' };
import { contracts } from '../app/payment.mjs';

export const operatorAddresses = Object.freeze({ erc20EscrowObligation: contracts.escrow,
  trustedOracleArbiter: contracts.oracle, stringObligation: contracts.fulfilment, eas: contracts.eas });
const zero = `0x${'0'.repeat(64)}`;
const tokenABI = parseAbi(['function approve(address spender,uint256 amount) returns (bool)']);
const demandType = getAbiItem({ abi: oracleArtifact.abi, name: 'decodeDemandData' }).outputs[0];
const escrowType = getAbiItem({ abi: escrowArtifact.abi, name: 'doObligation' }).inputs[0];
const stringType = getAbiItem({ abi: fulfilmentArtifact.abi, name: 'decodeObligationData' }).outputs[0];

// Deliberately limited to the existing operator CLI's pinned Sepolia interfaces.
// Signature, finality, case binding and gas/journal guards remain the caller's responsibility.
export function createAlkahestOperator(wallet, reader) {
  const write = (address, abi, functionName, args) => wallet.writeContract({ address, abi, functionName, args });
  const attestedWrite = async (address, abi, args) => {
    const hash = await write(address, abi, 'doObligation', args);
    const receipt = await reader.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, 'success', 'Attestation transaction reverted.');
    const logs = parseEventLogs({ abi: easArtifact.abi, eventName: 'Attested', logs: receipt.logs
      .filter(log => isAddressEqual(log.address, contracts.eas)) })
      .filter(log => isAddressEqual(log.args.attester, address));
    assert.equal(logs.length, 1, 'Expected exactly one matching attestation event.');
    return { hash, attested: logs[0].args };
  };
  const obligation = async (address, abi, dataType, uid) => {
    const [attestation, schema] = await Promise.all([
      reader.readContract({ address: contracts.eas, abi: easArtifact.abi, functionName: 'getAttestation', args: [uid] }),
      reader.readContract({ address, abi, functionName: 'ATTESTATION_SCHEMA' }),
    ]);
    assert.equal(attestation.uid, uid, 'Attestation UID mismatch.');
    assert.equal(attestation.schema, schema, 'Unsupported attestation schema.');
    assert(isAddressEqual(attestation.attester, address), 'Attestation issuer mismatch.');
    return { ...attestation, data: decodeAbiParameters([dataType], attestation.data)[0] };
  };
  return {
    approve: token => write(token.address, tokenABI, 'approve', [contracts.escrow, token.value]),
    encodeDemand: demand => encodeAbiParameters([demandType], [demand]),
    fund: (price, demand, expiry) => attestedWrite(contracts.escrow, escrowArtifact.abi,
      [{ arbiter: demand.arbiter, demand: demand.demand, token: price.address, amount: price.value }, expiry]),
    getEscrow: uid => obligation(contracts.escrow, escrowArtifact.abi, escrowType, uid),
    fulfil: (item, refUID) => attestedWrite(contracts.fulfilment, fulfilmentArtifact.abi, [{ item, schema: zero }, refUID]),
    getFulfilment: uid => obligation(contracts.fulfilment, fulfilmentArtifact.abi, stringType, uid),
    requestArbitration: (uid, oracle, demand) => write(contracts.oracle, oracleArtifact.abi, 'requestArbitration', [uid, oracle, demand]),
    arbitrate: (uid, demand, decision) => write(contracts.oracle, oracleArtifact.abi, 'arbitrate', [uid, demand, decision]),
    collect: (uid, fulfilment) => write(contracts.escrow, escrowArtifact.abi, 'collectEscrow', [uid, fulfilment]),
  };
}
