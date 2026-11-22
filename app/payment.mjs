import { createPublicClient, decodeAbiParameters, encodeAbiParameters, encodeFunctionData, encodePacked, http,
  isAddressEqual, keccak256, parseAbi, parseAbiParameters, parseEventLogs, toHex } from 'viem';
import { sepolia } from 'viem/chains';
import { verifyCollectionReceipt } from '../src/settlement-evidence.mjs';
import { AMOUNT, PAYMENT_CHAIN, USDC, assert } from './domain.mjs';

export const contracts = {
  escrow: '0xB2c808911E84E80156101983897Da7c80e13cB47',
  oracle: '0x3B2a812E3eb3B729D40d866Da16c2BB2b6cDd2f2',
  fulfilment: '0xC51C938f5497be8157DAf8CCc3Eb11Afb8b752C0',
  eas: '0xC2679fBD37d54388Ce493F1DB75320D236e1815e',
};

const tokenABI = parseAbi([
  'function decimals() view returns (uint8)', 'function approve(address spender,uint256 amount) returns (bool)',
  'event Approval(address indexed owner,address indexed spender,uint256 value)',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
]);
const escrowABI = parseAbi([
  'function doObligation((address token,uint256 amount,address arbiter,bytes demand) data,uint64 expirationTime) returns (bytes32)',
  'function collectEscrow(bytes32 escrow,bytes32 fulfilment) returns (bool)',
  'function reclaimExpired(bytes32 uid) returns (bool)',
]);
const stringABI = parseAbi(['function doObligation((string item,bytes32 schema) data,bytes32 refUID) returns (bytes32)']);
const oracleABI = parseAbi([
  'function arbitrate(bytes32 fulfillmentUid,bytes demand,bool decision)',
  'event ArbitrationMade(bytes32 indexed decisionKey,bytes32 indexed obligation,address indexed oracle,bool decision)',
]);
const easABI = parseAbi([
  'function getAttestation(bytes32 uid) view returns ((bytes32 uid,bytes32 schema,uint64 time,uint64 expirationTime,uint64 revocationTime,bytes32 refUID,address recipient,address attester,bool revocable,bytes data))',
  'event Attested(address indexed recipient,address indexed attester,bytes32 uid,bytes32 indexed schemaUID)',
  'event Revoked(address indexed recipient,address indexed attester,bytes32 uid,bytes32 indexed schemaUID)',
]);
const zeroHash = `0x${'0'.repeat(64)}`;
const nlaParameters = parseAbiParameters('(string arbitrationProvider,string arbitrationModel,string arbitrationPrompt,string demand)');
const oracleParameters = parseAbiParameters('(address oracle,bytes data)');
const escrowParameters = parseAbiParameters('(address token,uint256 amount,address arbiter,bytes demand)');
const stringParameters = parseAbiParameters('(string item,bytes32 schema)');

export function encodeAgreementDemand(agreement) {
  // Match the wire format in Arkhai NLA's nla.ts. Counsel supplies the decision.
  const inner = encodeAbiParameters(nlaParameters, [{
    arbitrationProvider: 'genlayer', arbitrationModel: 'CounselSupervisor/counsel-1',
    arbitrationPrompt: agreement.version.terms.disputeProcedure, demand: agreement.version.canonical,
  }]);
  return { inner, outer: encodeAbiParameters(oracleParameters, [{ oracle: agreement.oracle, data: inner }]) };
}

const operations = {
  approve: { role: 'payer', state: 'accepted' },
  fund: { role: 'payer', state: 'token_approved' },
  fulfilment: { role: 'fulfiller', state: 'fulfilment_pending' },
  arbitrate: { role: 'oracle', state: 'release_ready' },
  collect: { role: 'fulfiller', state: 'arbitrated' },
  refund: { role: 'payer', states: ['funded', 'fulfilment_pending', 'under_review', 'refund_ready', 'manual_review', 'release_ready', 'arbitrated'] },
};

export function paymentIntent(agreement, actor, step) {
  const op = Object.hasOwn(operations, step) ? operations[step] : null;
  assert(op, 404, 'Unknown payment action.');
  assert(agreement[op.role] === actor, 403, `The ${op.role} wallet must authorise this transaction.`);
  assert((op.states ?? [op.state]).includes(agreement.state), 409, 'This transaction is unavailable in the current agreement state.');
  const expiry = BigInt(Date.parse(agreement.version.terms.expiry) / 1000);
  const demand = encodeAgreementDemand(agreement);
  const amount = BigInt(AMOUNT);
  const calls = {
    approve: () => [USDC, tokenABI, 'approve', [contracts.escrow, amount]],
    fund: () => [contracts.escrow, escrowABI, 'doObligation', [{ token: USDC, amount, arbiter: contracts.oracle, demand: demand.outer }, expiry]],
    fulfilment: () => [contracts.fulfilment, stringABI, 'doObligation', [{ item: agreement.fulfilment.canonical, schema: zeroHash }, agreement.escrow.uid]],
    arbitrate: () => [contracts.oracle, oracleABI, 'arbitrate', [agreement.fulfilment.uid, demand.inner, true]],
    collect: () => [contracts.escrow, escrowABI, 'collectEscrow', [agreement.escrow.uid, agreement.fulfilment.uid]],
    refund: () => [contracts.escrow, escrowABI, 'reclaimExpired', [agreement.escrow.uid]],
  };
  const [to, abi, functionName, args] = calls[step]();
  return { from: actor, to, data: encodeFunctionData({ abi, functionName, args }), chainId: PAYMENT_CHAIN, value: '0x0', step };
}

function paymentClient(env) {
  return createPublicClient({ chain: sepolia, transport: http(env.SEPOLIA_RPC_URL || 'https://sepolia.gateway.tenderly.co',
    { timeout: 8000, retryCount: 0 }) });
}

export async function quotePayment(env, agreement, intent) {
  const cap = BigInt(env.SEPOLIA_MAX_GAS_WEI ?? '0');
  assert(cap > 0n, 503, 'An authorised Sepolia gas cap must be configured.');
  const client = paymentClient(env);
  const [id, block] = await Promise.all([client.getChainId(), client.getBlock()]);
  assert(id === PAYMENT_CHAIN, 503, 'The payment RPC did not identify as Sepolia.');
  const expired = BigInt(Date.parse(agreement.version.terms.expiry) / 1000) <= block.timestamp;
  assert(intent.step === 'refund' ? expired : !expired, 409, intent.step === 'refund' ? 'The escrow has not expired.' : 'The escrow has expired.');
  const [estimate, fees] = await Promise.all([
    client.estimateGas({ account: intent.from, to: intent.to, data: intent.data, value: 0n }),
    client.estimateFeesPerGas(),
  ]);
  const gas = (estimate * 120n + 99n) / 100n;
  assert(gas * fees.maxFeePerGas <= cap, 409, 'The estimated maximum fee exceeds the authorised Sepolia cap.');
  return { ...intent, gas: toHex(gas), maxFeePerGas: toHex(fees.maxFeePerGas), maxPriorityFeePerGas: toHex(fees.maxPriorityFeePerGas) };
}

function event(receipt, address, abi, name, expected) {
  const matches = parseEventLogs({ abi, eventName: name, logs: receipt.logs.filter(log => isAddressEqual(log.address, address)) })
    .filter(log => Object.entries(expected).every(([key, value]) => typeof value === 'string'
      ? log.args[key]?.toLowerCase() === value.toLowerCase() : log.args[key] === value));
  assert(matches.length === 1, 422, `Expected one matching ${name} event.`);
  return matches[0].args;
}

export async function verifyPayment(env, agreement, intent, hash) {
  const client = paymentClient(env);
  const chainId = await client.getChainId();
  assert(chainId === PAYMENT_CHAIN, 503, 'The payment RPC is not Sepolia.');
  const latestFinal = await client.getBlock({ blockTag: 'finalized' });
  const receipt = await client.getTransactionReceipt({ hash }).catch(error => {
    if (error.name === 'TransactionReceiptNotFoundError') return null;
    throw error;
  });
  if (!receipt || latestFinal.number < receipt.blockNumber) return null;
  const [tx, block] = await Promise.all([client.getTransaction({ hash }), client.getBlock({ blockNumber: receipt.blockNumber })]);
  assert(receipt.blockHash === block.hash && tx.hash === hash && tx.to && isAddressEqual(tx.to, intent.to)
    && isAddressEqual(tx.from, intent.from) && tx.value === 0n && tx.input === intent.data, 422, 'The final transaction does not match the reserved intent.');
  assert(tx.gas <= BigInt(intent.gas) && (tx.maxFeePerGas ?? tx.gasPrice) <= BigInt(intent.maxFeePerGas),
    422, 'The signed transaction exceeded its quoted gas limits.');
  if (receipt.status === 'reverted') return { reverted: true, hash, block: block.number.toString(), blockHash: block.hash };
  assert(receipt.status === 'success', 422, 'The Sepolia transaction has an unknown execution result.');
  const proof = { hash, chainId, block: block.number.toString(), blockHash: block.hash, step: intent.step };
  const at = (uid, blockNumber = block.number) => client.readContract({ address: contracts.eas, abi: easABI,
    functionName: 'getAttestation', args: [uid], blockNumber });
  const amount = BigInt(AMOUNT);
  switch (intent.step) {
    case 'approve':
      event(receipt, USDC, tokenABI, 'Approval', { owner: agreement.payer, spender: contracts.escrow, value: amount });
      return proof;
    case 'fund': {
      const { uid } = event(receipt, contracts.eas, easABI, 'Attested', { attester: contracts.escrow, recipient: agreement.payer });
      event(receipt, USDC, tokenABI, 'Transfer', { from: agreement.payer, to: contracts.escrow, value: amount });
      const [state, decimals] = await Promise.all([at(uid), client.readContract({ address: USDC, abi: tokenABI, functionName: 'decimals' })]);
      const [data] = decodeAbiParameters(escrowParameters, state.data);
      assert(decimals === 6 && state.uid === uid && isAddressEqual(state.recipient, agreement.payer)
        && isAddressEqual(state.attester, contracts.escrow) && isAddressEqual(data.arbiter, contracts.oracle)
        && isAddressEqual(data.token, USDC) && data.amount === amount && data.demand === encodeAgreementDemand(agreement).outer
        && state.revocationTime === 0n && state.expirationTime === BigInt(Date.parse(agreement.version.terms.expiry) / 1000),
      422, 'The funded escrow attestation does not bind the accepted agreement.');
      return { ...proof, uid, contract: contracts.escrow, token: USDC, amount: AMOUNT,
        payer: agreement.payer, beneficiary: agreement.fulfiller, termsHash: agreement.version.hash };
    }
    case 'fulfilment': {
      const { uid } = event(receipt, contracts.eas, easABI, 'Attested', { attester: contracts.fulfilment, recipient: agreement.fulfiller });
      const state = await at(uid);
      assert(state.refUID === agreement.escrow.uid && isAddressEqual(state.recipient, agreement.fulfiller)
        && isAddressEqual(state.attester, contracts.fulfilment)
        && decodeAbiParameters(stringParameters, state.data)[0].item === agreement.fulfilment.canonical,
      422, 'The attestation does not bind the submitted fulfilment.');
      return { ...proof, uid };
    }
    case 'arbitrate': {
      const decisionKey = keccak256(encodePacked(['bytes32', 'bytes'], [agreement.fulfilment.uid, encodeAgreementDemand(agreement).inner]));
      event(receipt, contracts.oracle, oracleABI, 'ArbitrationMade', {
        decisionKey, obligation: agreement.fulfilment.uid, oracle: agreement.oracle, decision: true,
      });
      return { ...proof, decisionKey };
    }
    case 'collect': {
      const collection = verifyCollectionReceipt({ txHash: hash, escrowContract: contracts.escrow, escrowUid: agreement.escrow.uid,
        fulfilmentUid: agreement.fulfilment.uid, token: USDC, beneficiary: agreement.fulfiller, amount },
      { chainId, receipt: { ...receipt, status: '0x1', blockNumber: toHex(block.number) },
        canonicalBlock: { hash: block.hash, number: toHex(block.number) }, finalizedBlock: { number: toHex(latestFinal.number) } });
      const state = await at(agreement.escrow.uid);
      assert(state.revocationTime !== 0n, 422, 'The collected escrow attestation is still active.');
      return { ...proof, ...collection };
    }
    case 'refund': {
      const uid = agreement.escrow.uid;
      event(receipt, contracts.eas, easABI, 'Revoked', { uid, attester: contracts.escrow, recipient: agreement.payer });
      event(receipt, USDC, tokenABI, 'Transfer', { from: contracts.escrow, to: agreement.payer, value: amount });
      const state = await at(uid);
      assert(state.revocationTime !== 0n && block.timestamp >= state.expirationTime, 422, 'The refund did not follow escrow expiry.');
      return { ...proof, escrowUid: uid, amount: AMOUNT, token: USDC, beneficiary: agreement.payer };
    }
    default:
      throw new Error('Invalid payment verification step');
  }
}
