import assert from 'node:assert/strict';
import { createPublicClient, createWalletClient, http, keccak256, parseAbi, parseEventLogs, stringToHex } from 'viem';
import { foundry } from 'viem/chains';
import { AMOUNT, USDC } from '../app/domain.mjs';
import { contracts } from '../app/payment.mjs';
import { rejectionArbiters, rejectionEscrowDemand } from '../app/rejection-escrow.mjs';

const transport = http('http://127.0.0.1:18545', { retryCount: 0, timeout: 35_000 });
const rpc = createPublicClient({ chain: foundry, transport });
const writer = createWalletClient({ chain: foundry, transport });
const payer = '0x78aed8708927cfdd927673fa6aab36a3440fddb9';
const fulfiller = '0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09';
const oracle = '0xeb33609f717534e23bd9f7a5aecac0c532d22f02';
const expectedFork = BigInt(process.argv[2] ?? '0');
assert(expectedFork > 0n);
assert.equal(await rpc.getChainId(), 31337);
const metadata = await rpc.request({ method: 'anvil_metadata' });
assert.equal(BigInt(metadata.forkedNetwork.forkBlockNumber), expectedFork);
const sepolia = createPublicClient({ transport: http('https://ethereum-sepolia-rpc.publicnode.com') });
assert.equal(await sepolia.getChainId(), 11155111);
assert.equal((await sepolia.getBlock({ blockNumber: expectedFork })).hash, metadata.forkedNetwork.forkBlockHash);
const abi = parseAbi([
  'function approve(address,uint256) returns (bool)', 'function balanceOf(address) view returns (uint256)',
  'function doObligation((address arbiter,bytes demand,address token,uint256 amount),uint64) returns (bytes32)',
  'function doObligation((string item,bytes32 schema),bytes32) returns (bytes32)',
  'function arbitrate(bytes32,bytes,bool)', 'function collectEscrow(bytes32,bytes32) returns (bool)',
  'function reclaimExpired(bytes32) returns (bool)',
  'function getAttestation(bytes32) view returns ((bytes32 uid,bytes32 schema,uint64 time,uint64 expirationTime,uint64 revocationTime,bytes32 refUID,address recipient,address attester,bool revocable,bytes data))',
  'event Attested(address indexed recipient,address indexed attester,bytes32 uid,bytes32 indexed schemaUID)',
  'event EscrowCollected(bytes32 indexed escrow,bytes32 indexed fulfillment,address indexed fulfiller)',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
]);
const bytecodeHashes = {};
for (const address of [...Object.values(contracts), ...Object.values(rejectionArbiters)]) {
  const code = await rpc.getCode({ address });
  assert(code && code !== '0x', `Missing pinned bytecode at ${address}`);
  bytecodeHashes[address] = keccak256(code);
}
for (const account of [payer, fulfiller, oracle]) {
  await rpc.request({ method: 'anvil_impersonateAccount', params: [account] });
  await rpc.request({ method: 'anvil_setBalance', params: [account, '0x8ac7230489e80000'] });
}
const amount = BigInt(AMOUNT);
const expiry = (await rpc.getBlock()).timestamp + 86400n;
const demand = rejectionEscrowDemand({ payer, fulfiller, oracle, version: { hash: keccak256(stringToHex('thesmia local fork fixture')) } }, contracts);
const submissions = [];
async function execute(account, address, functionName, args) {
  const hash = await writer.writeContract({ account, address, abi, functionName, args });
  const receipt = await rpc.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, 'success');
  submissions.push({ functionName, hash, gasUsed: receipt.gasUsed });
  return receipt;
}
async function attested(account, address, args) {
  const receipt = await execute(account, address, 'doObligation', args);
  const [event, ...others] = parseEventLogs({ abi, eventName: 'Attested',
    logs: receipt.logs.filter(log => log.address.toLowerCase() === contracts.eas.toLowerCase()) });
  assert(event && others.length === 0);
  assert.equal(event.args.recipient.toLowerCase(), account);
  return event.args.uid;
}
function balance(account) {
  return rpc.readContract({ address: USDC, abi, functionName: 'balanceOf', args: [account] });
}
function canCollect(account, escrow, obligation) {
  return rpc.simulateContract({ account, address: contracts.escrow, abi, functionName: 'collectEscrow', args: [escrow, obligation] });
}
const payerBeforeFunding = await balance(payer);
const fulfillerBefore = await balance(fulfiller);
await execute(payer, USDC, 'approve', [contracts.escrow, 2n * amount]);
const terms = { arbiter: demand.arbiter, demand: demand.outer, token: USDC, amount };
const escrow = await attested(payer, contracts.escrow, [terms, expiry]);
const otherEscrow = await attested(payer, contracts.escrow, [terms, expiry]);
const schema = `0x${'0'.repeat(64)}`;
const fulfilment = await attested(fulfiller, contracts.fulfilment, [{ item: 'Deficient evidence fork fixture', schema }, escrow]);
const claim = await attested(payer, contracts.fulfilment, [{ item: 'Bound refund claim fork fixture', schema }, escrow]);
await assert.rejects(canCollect(payer, escrow, claim), /revert/i);
await assert.rejects(rpc.simulateContract({ account: payer, address: contracts.escrow, abi,
  functionName: 'reclaimExpired', args: [escrow] }), /revert/i);
await execute(fulfiller, contracts.oracle, 'arbitrate', [claim, demand.refund, true]);
await assert.rejects(canCollect(payer, escrow, claim), /revert/i);
await execute(oracle, contracts.oracle, 'arbitrate', [claim, demand.release, true]);
await assert.rejects(canCollect(payer, escrow, claim), /revert/i);
await execute(oracle, contracts.oracle, 'arbitrate', [fulfilment, demand.refund, true]);
await assert.rejects(canCollect(fulfiller, escrow, fulfilment), /revert/i);
await execute(oracle, contracts.oracle, 'arbitrate', [claim, demand.refund, true]);
await assert.rejects(canCollect(payer, otherEscrow, claim), /revert/i);
assert((await rpc.getBlock()).timestamp < expiry);
const payerBeforeRefund = await balance(payer);
const receipt = await execute(payer, contracts.escrow, 'collectEscrow', [escrow, claim]);
const payerAfterRefund = await balance(payer);
assert.equal(payerBeforeFunding - payerBeforeRefund, 2n * amount);
assert.equal(payerAfterRefund - payerBeforeRefund, amount);
assert.equal(await balance(fulfiller), fulfillerBefore);
const state = await rpc.readContract({ address: contracts.eas, abi, functionName: 'getAttestation', args: [escrow] });
assert(state.revocationTime > 0n && state.revocationTime < expiry);
const collection = parseEventLogs({ abi, eventName: 'EscrowCollected',
  logs: receipt.logs.filter(log => log.address.toLowerCase() === contracts.escrow.toLowerCase()) }).map(({ args }) => ({
  escrow: args.escrow, fulfillment: args.fulfillment, fulfiller: args.fulfiller.toLowerCase(),
}));
assert.deepEqual(collection, [{ escrow, fulfillment: claim, fulfiller: payer }]);
const transfers = parseEventLogs({ abi, eventName: 'Transfer',
  logs: receipt.logs.filter(log => log.address.toLowerCase() === USDC.toLowerCase()) }).map(({ args }) => ({
  from: args.from.toLowerCase(), to: args.to.toLowerCase(), value: args.value,
}));
assert.deepEqual(transfers, [{ from: contracts.escrow.toLowerCase(), to: payer, value: amount }]);
await assert.rejects(canCollect(payer, escrow, claim), /revert/i);
const correspondingFulfilment = await attested(fulfiller, contracts.fulfilment, [{ item: 'Approved fork fixture', schema }, otherEscrow]);
await execute(oracle, contracts.oracle, 'arbitrate', [correspondingFulfilment, demand.release, true]);
await execute(fulfiller, contracts.escrow, 'collectEscrow', [otherEscrow, correspondingFulfilment]);
assert.equal(await balance(fulfiller) - fulfillerBefore, amount);
console.log(JSON.stringify({ fork: { chainId: 11155111, block: expectedFork }, executionChain: 31337,
  bytecodeHashes, submissions, collection, payerBeforeRefund, payerAfterRefund, revocationTime: state.revocationTime,
  expiry, approvedBranchPaidFulfiller: true,
  blocked: ['missing approval', 'early expiry reclaim', 'wrong oracle', 'wrong decision branch', 'wrong recipient', 'wrong escrow', 'duplicate collection'] },
(_, value) => typeof value === 'bigint' ? value.toString() : value, 2));
