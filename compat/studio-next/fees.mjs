import { CHAIN_ID } from './network.mjs';

export function units(value, label) {
  if (typeof value !== 'string' || !/^(?:0|[1-9][0-9]*)$/.test(value)) {
    throw new TypeError(`${label} must be a decimal base-unit string.`);
  }
  return BigInt(value);
}

export function feeOptions(profile, operation, appealRounds = 0) {
  if (!['deploy', 'write'].includes(operation?.kind)) throw new Error('Unknown Studio-dev operation kind.');
  if (profile?.version !== 1 || Number(profile.chainId) !== CHAIN_ID || !profile.measuredAt) {
    throw new Error('A measured Studio-dev fee profile is required.');
  }
  const entry = operation.kind === 'deploy' ? profile.deploy
    : Object.hasOwn(profile.methods ?? {}, operation.functionName) ? profile.methods[operation.functionName] : undefined;
  if (!entry) throw new Error('The operation has no measured fee profile entry.');
  if (!Number.isSafeInteger(appealRounds) || appealRounds < 0 || appealRounds > 32) {
    throw new TypeError('Appeal rounds must be an integer between 0 and 32.');
  }
  const rotations = units(entry.rotationsPerRound, 'Rotations');
  return {
    leaderTimeunitsAllocation: units(entry.leaderTimeunitsAllocation, 'Leader time units'),
    validatorTimeunitsAllocation: units(entry.validatorTimeunitsAllocation, 'Validator time units'),
    executionBudgetPerRound: units(entry.executionBudgetPerRound, 'Execution budget'),
    totalMessageFees: units(entry.totalMessageFees, 'Child message budget'),
    appealRounds: BigInt(appealRounds),
    rotations: Array.from({ length: appealRounds + 1 }, () => rotations),
  };
}

export async function quoteOperation(client, operation, profile, { appealRounds = 0 } = {}) {
  if (await client.getChainId() !== CHAIN_ID) throw new Error('Invalid chain for a Studio-dev transaction.');
  const payableValue = units(operation.payableValue ?? '0', 'Payable contract value');
  if (operation.kind === 'deploy' && payableValue !== 0n) {
    throw new Error('Studio-dev contract deployments use zero payable value.');
  }
  const { distribution, feeValue, messageAllocations } = await client.estimateTransactionFees(
    feeOptions(profile, operation, appealRounds),
  );
  if (typeof feeValue !== 'bigint' || feeValue < 0n || !distribution) {
    throw new Error('The SDK returned an invalid fee quote.');
  }
  return { fees: { distribution, feeValue, ...(messageAllocations ? { messageAllocations } : {}) }, payableValue,
    operationKey: operationKey(operation) };
}

export async function submitQuotedOperation(client, operation, quote, { maxFee, maxPayableValue }) {
  if (await client.getChainId() !== CHAIN_ID) throw new Error('Invalid chain for a Studio-dev transaction.');
  if (quote.operationKey !== operationKey(operation)) throw new Error('The quote belongs to a different operation.');
  if (typeof maxFee !== 'bigint' || typeof maxPayableValue !== 'bigint' || maxFee < 0n || maxPayableValue < 0n) {
    throw new Error('Explicit fee and payable value limits are required.');
  }
  if (quote.fees.feeValue > maxFee || quote.payableValue > maxPayableValue) {
    throw new Error('The quote exceeds the authorised fee or payable value.');
  }
  const args = operation.args ?? [];
  if (operation.kind === 'deploy') {
    return client.deployContract({ code: operation.code, args, fees: quote.fees });
  }
  if (operation.kind !== 'write') throw new Error('Unknown Studio-dev operation kind.');
  return client.writeContract({ address: operation.address, functionName: operation.functionName,
    args, value: quote.payableValue, fees: quote.fees });
}

function operationKey(operation) {
  return JSON.stringify(operation, (_, value) => typeof value === 'bigint' ? { integer: value.toString() } : value);
}
