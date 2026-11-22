import { readFile } from 'node:fs/promises';
import { createPublicClient, http, parseAbi } from 'viem';
import { sepolia } from 'viem/chains';
import { createClient, studioDevnet } from '../compat/studio-next/worker-sdk.mjs';
import { verifyStudioNext } from '../compat/studio-next/network.mjs';
import { deployments } from '../app/assessment.mjs';
import { contracts } from '../app/payment.mjs';
import { AMOUNT, USDC, wallet } from '../app/domain.mjs';

const file = process.argv[2];
if (!file) throw new Error('Usage: node scripts/check-settlement-readiness.mjs <public-wallets.json>');
const addresses = JSON.parse(await readFile(file, 'utf8'));
const roles = ['payer', 'fulfiller', 'oracle'].map(role => [role, wallet(addresses[role])]);
if (new Set(roles.map(([, address]) => address)).size !== roles.length) throw new Error('Use three distinct Sepolia wallets.');

const payment = createPublicClient({ chain: sepolia, transport: http(
  process.env.SEPOLIA_RPC_URL || 'https://ethereum-sepolia-rpc.publicnode.com', { timeout: 12_000, retryCount: 1 },
) });
const preview = createClient({ chain: studioDevnet });
const abi = parseAbi(['function decimals() view returns (uint8)', 'function balanceOf(address) view returns (uint256)']);
const [chain, decimals, payerUsdc, balances, bytecode, feeConfig, authorised, signerBalance] = await Promise.all([
  payment.getChainId(),
  payment.readContract({ address: USDC, abi, functionName: 'decimals' }),
  payment.readContract({ address: USDC, abi, functionName: 'balanceOf', args: [roles[0][1]] }),
  Promise.all(roles.map(async ([role, address]) => [role, { address, ethWei: await payment.getBalance({ address }) }])),
  Promise.all(Object.values(contracts).map(address => payment.getCode({ address }))),
  verifyStudioNext(),
  preview.readContract({ address: deployments.supervisor, functionName: 'get_authorized_submitter', args: [], transactionHashVariant: 'latest-final' }),
  preview.getBalance({ address: deployments.signer }),
]);
if (chain !== sepolia.id || decimals !== 6 || bytecode.some(code => !code || code === '0x')) {
  throw new Error('Sepolia or one of the pinned payment contracts could not be verified.');
}
const report = {
  sepolia: { chain, token: USDC, decimals, payerUsdc, requiredUsdc: AMOUNT, wallets: Object.fromEntries(balances),
    minimumFundingPresent: payerUsdc >= BigInt(AMOUNT) && balances.every(([, item]) => item.ethWei > 0n) },
  studioDev: { chain: deployments.chainId, feesEnabled: feeConfig.enabled, supervisor: deployments.supervisor,
    authorised, matchesPinnedSigner: String(authorised).toLowerCase() === deployments.signer.toLowerCase(), signerBalance },
};
console.log(JSON.stringify(report, (_, value) => typeof value === 'bigint' ? value.toString() : value, 2));
if (!report.sepolia.minimumFundingPresent || !report.studioDev.matchesPinnedSigner || signerBalance === 0n) process.exitCode = 2;
