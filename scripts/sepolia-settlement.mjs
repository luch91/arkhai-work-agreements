import { readFile } from 'node:fs/promises';
import { contractAddresses, makeClient } from 'alkahest-ts';
import { createPublicClient, createWalletClient, encodeAbiParameters, encodePacked, http, isAddress, isAddressEqual, keccak256, parseAbi, parseEventLogs, publicActions, verifyMessage } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { getAdjudication } from '../compat/studio-next/read-adjudication.mjs';
import { reserveJob } from '../compat/studio-next/job-store.mjs';
import { sha256 } from '../src/evidence.mjs';
import { verifyCollectionReceipt } from '../src/settlement-evidence.mjs';
import { capSettlementWrite } from '../src/sepolia-wallet.mjs';

const TOKEN = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';
const AMOUNT = 1_000_000n;
const addresses = contractAddresses['Ethereum Sepolia'];
const supervisor = '0x802dfB88ccfFc4959c91047109C2a4723f29F066';
const submitter = '0x875C380d2CFE7b6BaFDF34F57394E4FEF332e205';
const { erc20EscrowObligation: escrowAddress, trustedOracleArbiter: arbiter, stringObligation, eas } = addresses;
const erc20 = parseAbi(['function decimals() view returns (uint8)', 'function balanceOf(address) view returns (uint256)',
  'event Transfer(address indexed from,address indexed to,uint256 value)']);
const attestedAbi = parseAbi(['event Attested(address indexed recipient,address indexed attester,bytes32 uid,bytes32 indexed schemaUID)']);
const arbitrationAbi = parseAbi(['event ArbitrationRequested(bytes32 indexed obligation,address indexed oracle,bytes demand)',
  'event ArbitrationMade(bytes32 indexed decisionKey,bytes32 indexed obligation,address indexed oracle,bool decision)']);
const transport = () => http(process.env.SEPOLIA_RPC_URL || 'https://sepolia.gateway.tenderly.co', { timeout: 15_000, retryCount: 0 });
const reader = createPublicClient({ chain: sepolia, transport: transport() });
const abiQuantity = value => `0x${value.toString(16)}`;
const json = value => JSON.stringify(value, (_, item) => typeof item === 'bigint' ? item.toString() : item, 2);
const hashPattern = /^0x[0-9a-f]{64}$/i;

async function publicChecks(roles) {
  const [chain, decimals, ...codes] = await Promise.all([
    reader.getChainId(), reader.readContract({ address: TOKEN, abi: erc20, functionName: 'decimals' }),
    ...[escrowAddress, arbiter, stringObligation, eas].map(address => reader.getCode({ address })),
  ]);
  if (chain !== sepolia.id || decimals !== 6 || codes.some(code => !code || code === '0x')) {
    throw new Error('Sepolia chain, USDC decimals or deployed Alkahest bytecode could not be verified.');
  }
  const balances = await Promise.all(Object.entries(roles).map(async ([role, address]) => [role, {
    address, eth: await reader.getBalance({ address }),
    usdc: await reader.readContract({ address: TOKEN, abi: erc20, functionName: 'balanceOf', args: [address] }),
  }]));
  return { chain, token: TOKEN, amount: AMOUNT, escrowAddress, arbiter, stringObligation, eas,
    balances: Object.fromEntries(balances) };
}

async function finalized(hash) {
  if (!hashPattern.test(hash ?? '')) throw new Error('A Sepolia transaction hash is required.');
  const receipt = await reader.getTransactionReceipt({ hash });
  const [finalBlock, canonical] = await Promise.all([
    reader.getBlock({ blockTag: 'finalized' }), reader.getBlock({ blockNumber: receipt.blockNumber }),
  ]);
  if (receipt.status !== 'success' || canonical.hash !== receipt.blockHash || finalBlock.number < receipt.blockNumber) {
    throw new Error(`A successful canonical finalized receipt is required for ${hash}.`);
  }
  return { receipt, finalBlock, canonical };
}

function verifyEvent(receipt, address, abi, eventName, expected) {
  const matching = parseEventLogs({ abi, eventName, logs: receipt.logs.filter(log => isAddressEqual(log.address, address)) })
    .filter(log => Object.entries(expected).every(([key, value]) => typeof value === 'string'
      ? log.args[key]?.toLowerCase() === value.toLowerCase() : log.args[key] === value));
  if (matching.length !== 1) throw new Error(`Expected exactly one bound ${eventName} event.`);
}

async function main() {
  const [step, file] = process.argv.slice(2);
  if (!['inspect', 'acceptance-message', 'approve-token', 'fund', 'fulfil', 'request', 'arbitrate', 'collect', 'verify'].includes(step) || !file) {
    throw new Error('Usage: node scripts/sepolia-settlement.mjs <step> <case.json>');
  }
  const config = JSON.parse(await readFile(file, 'utf8'));
  const { id, version, payer, fulfiller, oracle, terms, acceptance, fulfilment, escrowUid, fulfilmentUid, transactions = {} } = config;
  const roles = { payer, fulfiller, oracle };
  if (Object.values(roles).some(address => !isAddress(address))
      || new Set(Object.values(roles).map(address => address.toLowerCase())).size !== 3) {
    throw new Error('Three distinct Sepolia accounts are required.');
  }
  if (step === 'inspect') return publicChecks(roles);
  if (typeof terms !== 'string' || !terms.trim() || !/^[a-zA-Z0-9_-]{1,55}$/.test(id ?? '')
      || !Number.isSafeInteger(version) || version < 1) {
    throw new Error('Case ID, agreement version and agreed terms are required.');
  }
  const termsHash = sha256(terms);
  const expires = BigInt(config.expires);
  const message = `Accept Sepolia agreement ${id}\nVersion ${version}\nTerms SHA-256 ${termsHash}\nPayer ${payer.toLowerCase()}\n` +
    `Fulfiller ${fulfiller.toLowerCase()}\nOracle ${oracle.toLowerCase()}\nAmount ${AMOUNT}\nExpiry ${expires}`;
  if (step === 'acceptance-message') return { message, termsHash };
  const observation = await publicChecks(roles);
  if (step === 'verify') {
    const { receipt, finalBlock, canonical } = await finalized(transactions.collect);
    const rpcReceipt = { ...receipt, status: '0x1', blockNumber: abiQuantity(receipt.blockNumber) };
    const result = verifyCollectionReceipt({ txHash: transactions.collect, escrowContract: escrowAddress,
      token: TOKEN, beneficiary: fulfiller, escrowUid, fulfilmentUid, amount: AMOUNT },
    { chainId: sepolia.id, receipt: rpcReceipt, finalizedBlock: { number: abiQuantity(finalBlock.number) },
      canonicalBlock: { hash: canonical.hash, number: abiQuantity(canonical.number) } });
    const balances = {};
    for (const [label, blockNumber] of [['before', receipt.blockNumber - 1n], ['after', receipt.blockNumber]]) {
      balances[label] = await reader.readContract({ address: TOKEN, abi: erc20,
        functionName: 'balanceOf', args: [fulfiller], blockNumber });
    }
    if (balances.after - balances.before !== AMOUNT) throw new Error('The exact beneficiary balance change could not be verified.');
    return { ...observation, collection: result, beneficiaryBalance: balances, finalizedAtBlock: finalBlock.number };
  }
  for (const role of ['payer', 'fulfiller']) {
    if (!await verifyMessage({ address: roles[role], message, signature: acceptance?.[role] })) {
      throw new Error(`Verified ${role} signature over the same agreement is required.`);
    }
  }
  const role = { 'approve-token': 'payer', fund: 'payer', fulfil: 'fulfiller', request: 'fulfiller',
    arbitrate: 'oracle', collect: 'fulfiller' }[step];
  const key = process.env.SEPOLIA_OPERATOR_KEY;
  if (!hashPattern.test(key ?? '')) throw new Error(`A dedicated Sepolia ${role} signer is required.`);
  const account = privateKeyToAccount(key);
  if (!isAddressEqual(account.address, roles[role])) throw new Error(`The signer must be the agreement ${role}.`);
  if (process.env.SEPOLIA_CONFIRM_STEP !== `${id}:${step}`) throw new Error(`Confirm this exact action with ${id}:${step}.`);
  const maxFee = BigInt(process.env.SEPOLIA_MAX_GAS_WEI ?? '0');
  if (maxFee <= 0n) throw new Error('An explicit per-action Sepolia gas cap is required.');
  if (observation.balances[role].eth === 0n) throw new Error(`The Sepolia ${role} account needs test ETH for gas.`);
  if (['approve-token', 'fund'].includes(step) && observation.balances.payer.usdc < AMOUNT) {
    throw new Error('The Sepolia payer needs at least one test USDC.');
  }
  if ((await reader.getBlock()).timestamp >= expires) throw new Error('The agreement expiry has passed.');

  const wallet = createWalletClient({ account, chain: sepolia, transport: transport() }).extend(publicActions);
  let saveSubmission;
  let submitted;
  const client = makeClient(capSettlementWrite(wallet, reader, maxFee, async hash => {
    console.log(json({ action: step, transactionId: hash }));
    submitted = await saveSubmission(hash);
  }), addresses);
  const sdkOracle = client.arbiters.general.trustedOracle;
  const escrow = client.erc20.escrow.nonTierable;
  const innerDemand = encodeAbiParameters([{ type: 'string' }], [json({ id, version, termsHash, payer, fulfiller, expires })]);
  const demand = sdkOracle.encodeDemand({ oracle, data: innerDemand });
  if (['fulfil', 'request', 'arbitrate', 'collect'].includes(step)) {
    const { receipt } = await finalized(transactions.fund);
    verifyEvent(receipt, eas, attestedAbi, 'Attested', { uid: escrowUid, recipient: payer, attester: escrowAddress });
    verifyEvent(receipt, TOKEN, erc20, 'Transfer', { from: payer, to: escrowAddress, value: AMOUNT });
    const funded = await escrow.getObligation(escrowUid);
    if (funded.uid !== escrowUid || !isAddressEqual(funded.recipient, payer) || !isAddressEqual(funded.attester, escrowAddress)
        || !isAddressEqual(funded.data.arbiter, arbiter) || !isAddressEqual(funded.data.token, TOKEN)
        || funded.data.amount !== AMOUNT || funded.data.demand !== demand || funded.expirationTime !== expires
        || funded.revocationTime !== 0n) throw new Error('Escrow attestation does not bind the active funded agreement.');
  }
  if (['request', 'arbitrate', 'collect'].includes(step)) {
    const { receipt } = await finalized(transactions.fulfil);
    verifyEvent(receipt, eas, attestedAbi, 'Attested', { uid: fulfilmentUid, recipient: fulfiller, attester: stringObligation });
    const attestation = await client.stringObligation.getObligation(fulfilmentUid);
    if (attestation.refUID !== escrowUid || !isAddressEqual(attestation.recipient, fulfiller)
        || !isAddressEqual(attestation.attester, stringObligation) || attestation.data.item !== fulfilment) {
      throw new Error('Fulfilment attestation does not bind the funded agreement and fulfiller.');
    }
  }
  if (['arbitrate', 'collect'].includes(step)) {
    const { receipt } = await finalized(transactions.request);
    verifyEvent(receipt, arbiter, arbitrationAbi, 'ArbitrationRequested', { obligation: fulfilmentUid, oracle, demand });
    const decision = await getAdjudication({ address: supervisor, signer: submitter,
      transactionId: config.adjudication?.transactionId, canonicalInput: config.adjudication?.canonicalInput });
    const binding = JSON.parse(decision.input.demand);
    const submitted = JSON.parse(decision.input.fulfillment);
    if (decision.decision.verdict !== 'approve' || decision.input.escrowUid !== escrowUid
        || decision.input.fulfillmentUid !== fulfilmentUid || binding.agreementId !== id || binding.version !== version || binding.termsHash !== termsHash
        || binding.terms !== terms || submitted.fulfilment !== fulfilment) {
      throw new Error('Collection requires a verified approval bound to this exact agreement, escrow and fulfilment.');
    }
  }
  if (step === 'collect') {
    const { receipt } = await finalized(transactions.arbitrate);
    const decisionKey = keccak256(encodePacked(['bytes32', 'bytes'], [fulfilmentUid, innerDemand]));
    verifyEvent(receipt, arbiter, arbitrationAbi, 'ArbitrationMade', {
      decisionKey, obligation: fulfilmentUid, oracle, decision: true,
    });
  }
  const operations = {
    'approve-token': () => client.erc20.util.approve({ address: TOKEN, value: AMOUNT }, 'escrow'),
    fund: async () => {
      await finalized(transactions['approve-token']);
      const { hash, attested } = await escrow.create({ address: TOKEN, value: AMOUNT }, { arbiter, demand }, expires);
      console.log(json({ escrowUid: attested.uid, transactionHash: hash }));
      return hash;
    },
    fulfil: async () => {
      if (typeof fulfilment !== 'string' || !fulfilment.trim()) throw new Error('Fulfilment text is required.');
      const { hash, attested } = await client.stringObligation.doObligation(fulfilment, undefined, escrowUid);
      console.log(json({ fulfilmentUid: attested.uid, transactionHash: hash }));
      return hash;
    },
    request: () => sdkOracle.requestArbitration(fulfilmentUid, oracle, demand),
    arbitrate: () => sdkOracle.arbitrate(fulfilmentUid, innerDemand, true),
    collect: () => escrow.collect(escrowUid, fulfilmentUid),
  };
  const store = new URL('../data/sepolia/', import.meta.url);
  const slot = await reserveJob(store, { jobId: `${id}-${step}`, jobHash: sha256(json(config)), submitter: account.address });
  if (slot.submitted) return slot.submitted;
  saveSubmission = slot.save;
  const transactionId = await operations[step]();
  if (transactionId !== submitted?.transactionId) throw new Error('The SDK result did not match the recorded submission.');
  return submitted;
}

try {
  console.log(json(await main()));
} catch (error) {
  console.error(error.shortMessage ?? error.message);
  process.exitCode = 1;
}
