import { createPublicClient, decodeAbiParameters, encodeAbiParameters, encodeFunctionData, encodePacked, http,
  isAddressEqual, keccak256, parseAbi, parseAbiParameters, parseEventLogs, toHex } from 'viem';
import { sepolia } from 'viem/chains';
import { verifyCollectionReceipt } from '../src/settlement-evidence.mjs';
import { AMOUNT, PAYMENT_CHAIN, USDC, assert } from './domain.mjs';
import { rejectionClaim, rejectionEscrowDemand } from './rejection-escrow.mjs';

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
  'function doObligation((address arbiter,bytes demand,address token,uint256 amount) data,uint64 expirationTime) returns (bytes32)',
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
const escrowParameters = parseAbiParameters('(address arbiter,bytes demand,address token,uint256 amount)');
const stringParameters = parseAbiParameters('(string item,bytes32 schema)');

export function encodeAgreementDemand(agreement) {
  // Match the wire format in Arkhai NLA's nla.ts. Counsel supplies the decision.
  const inner = encodeAbiParameters(nlaParameters, [{
    arbitrationProvider: 'genlayer', arbitrationModel: 'CounselSupervisor/counsel-1',
    arbitrationPrompt: agreement.version.terms.disputeProcedure, demand: agreement.version.canonical,
  }]);
  return { inner, outer: encodeAbiParameters(oracleParameters, [{ oracle: agreement.oracle, data: inner }]) };
}

function escrowCondition(agreement) {
  if (agreement.version.terms.settlementMode === 'rejection-refund') return rejectionEscrowDemand(agreement, contracts);
  const { inner, outer } = encodeAgreementDemand(agreement);
  return { arbiter: contracts.oracle, release: inner, outer };
}

const operations = {
  approve: { role: 'payer', state: 'accepted' },
  fund: { role: 'payer', state: 'token_approved' },
  fulfilment: { role: 'fulfiller', state: 'fulfilment_pending' },
  arbitrate: { role: 'oracle', state: 'release_ready' },
  collect: { role: 'fulfiller', state: 'arbitrated' },
  'refund-claim': { role: 'payer', state: 'refund_ready' },
  'authorise-refund': { role: 'oracle', state: 'refund_claimed' },
  'refund-on-rejection': { role: 'payer', state: 'refund_authorised' },
  refund: { role: 'payer', states: ['funded', 'fulfilment_pending', 'under_review', 'refund_ready', 'refund_claimed', 'refund_authorised', 'manual_review', 'release_ready', 'arbitrated'] },
};

export function paymentIntent(agreement, actor, step) {
  const op = Object.hasOwn(operations, step) ? operations[step] : null;
  assert(op, 404, 'Unknown payment action.');
  assert(agreement[op.role] === actor, 403, `The ${op.role} wallet must authorise this transaction.`);
  assert((op.states ?? [op.state]).includes(agreement.state), 409, 'This transaction is unavailable in the current agreement state.');
  const expiry = BigInt(Date.parse(agreement.version.terms.expiry) / 1000);
  const demand = escrowCondition(agreement);
  const amount = BigInt(AMOUNT);
  if (['refund-claim', 'authorise-refund', 'refund-on-rejection'].includes(step)) {
    rejectionClaim(agreement);
    if (step !== 'refund-claim') assert(agreement.refundClaim?.uid && agreement.refundClaim.decisionHash === agreement.decision.txHash,
      409, 'A verified payer claim for this rejection is required.');
    if (step === 'refund-on-rejection') {
      const authorisation = agreement.paymentReceipts?.['authorise-refund'];
      assert(authorisation?.hash && authorisation.claimUid === agreement.refundClaim.uid && authorisation.decisionHash === agreement.decision.txHash,
        409, 'A final oracle authorisation for this claim is required.');
    }
  }
  const calls = {
    approve: () => [USDC, tokenABI, 'approve', [contracts.escrow, amount]],
    fund: () => [contracts.escrow, escrowABI, 'doObligation', [{ token: USDC, amount, arbiter: demand.arbiter, demand: demand.outer }, expiry]],
    fulfilment: () => [contracts.fulfilment, stringABI, 'doObligation', [{ item: agreement.fulfilment.canonical, schema: zeroHash }, agreement.escrow.uid]],
    arbitrate: () => [contracts.oracle, oracleABI, 'arbitrate', [agreement.fulfilment.uid, demand.release, true]],
    collect: () => [contracts.escrow, escrowABI, 'collectEscrow', [agreement.escrow.uid, agreement.fulfilment.uid]],
    'refund-claim': () => [contracts.fulfilment, stringABI, 'doObligation', [{ item: rejectionClaim(agreement), schema: zeroHash }, agreement.escrow.uid]],
    'authorise-refund': () => [contracts.oracle, oracleABI, 'arbitrate', [agreement.refundClaim.uid, demand.refund, true]],
    'refund-on-rejection': () => [contracts.escrow, escrowABI, 'collectEscrow', [agreement.escrow.uid, agreement.refundClaim.uid]],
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

export async function verifyPayment(env, agreement, intent, hash, client = paymentClient(env)) {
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
      const demand = escrowCondition(agreement);
      assert(decimals === 6 && state.uid === uid && isAddressEqual(state.recipient, agreement.payer)
        && isAddressEqual(state.attester, contracts.escrow) && isAddressEqual(data.arbiter, demand.arbiter)
        && isAddressEqual(data.token, USDC) && data.amount === amount && data.demand === demand.outer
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
    case 'refund-claim': {
      const { uid } = event(receipt, contracts.eas, easABI, 'Attested', { attester: contracts.fulfilment, recipient: agreement.payer });
      const state = await at(uid);
      assert(state.uid === uid && state.refUID === agreement.escrow.uid && state.revocationTime === 0n
        && isAddressEqual(state.recipient, agreement.payer) && isAddressEqual(state.attester, contracts.fulfilment)
        && decodeAbiParameters(stringParameters, state.data)[0].item === rejectionClaim(agreement),
      422, 'The payer claim does not bind the verified rejection.');
      return { ...proof, uid, decisionHash: agreement.decision.txHash };
    }
    case 'arbitrate':
    case 'authorise-refund': {
      const demand = escrowCondition(agreement);
      const refund = intent.step === 'authorise-refund';
      const uid = refund ? agreement.refundClaim.uid : agreement.fulfilment.uid;
      const decisionKey = keccak256(encodePacked(['bytes32', 'bytes'], [uid, refund ? demand.refund : demand.release]));
      event(receipt, contracts.oracle, oracleABI, 'ArbitrationMade', {
        decisionKey, obligation: uid, oracle: agreement.oracle, decision: true,
      });
      return { ...proof, decisionKey, ...(refund && { claimUid: uid, decisionHash: agreement.decision.txHash }) };
    }
    case 'collect':
    case 'refund-on-rejection': {
      const refund = intent.step === 'refund-on-rejection';
      const collection = verifyCollectionReceipt({ txHash: hash, escrowContract: contracts.escrow, escrowUid: agreement.escrow.uid,
        fulfilmentUid: refund ? agreement.refundClaim.uid : agreement.fulfilment.uid,
        token: USDC, beneficiary: refund ? agreement.payer : agreement.fulfiller, amount },
      { chainId, receipt: { ...receipt, status: '0x1', blockNumber: toHex(block.number) },
        canonicalBlock: { hash: block.hash, number: toHex(block.number) }, finalizedBlock: { number: toHex(latestFinal.number) } });
      const state = await at(agreement.escrow.uid);
      assert(state.revocationTime !== 0n, 422, 'The collected escrow attestation is still active.');
      if (refund) {
        event(receipt, contracts.eas, easABI, 'Revoked', { uid: agreement.escrow.uid, attester: contracts.escrow, recipient: agreement.payer });
        assert(state.revocationTime < state.expirationTime, 422, 'A rejection refund must complete before escrow expiry.');
      }
      return { ...proof, ...collection, ...(refund && { decisionHash: agreement.decision.txHash }) };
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
