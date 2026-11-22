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
const checks = await Promise.allSettled([
  payment.getChainId(),
  payment.readContract({ address: USDC, abi, functionName: 'decimals' }),
  payment.readContract({ address: USDC, abi, functionName: 'balanceOf', args: [roles[0][1]] }),
  Promise.all(roles.map(async ([role, address]) => [role, { address, ethWei: await payment.getBalance({ address }) }])),
  Promise.all(Object.values(contracts).map(address => payment.getCode({ address }))),
  verifyStudioNext(),
  preview.readContract({ address: deployments.supervisor, functionName: 'get_authorized_submitter', args: [], transactionHashVariant: 'latest-final' }),
  preview.getBalance({ address: deployments.signer }),
]);
const [chain, decimals, payerUsdc, balances, bytecode, feeConfig, authorised, signerBalance] = checks.map(check => check.value);
const sepoliaVerified = chain === sepolia.id && decimals === 6 && !!bytecode?.every(code => code && code !== '0x')
  && typeof payerUsdc === 'bigint' && Array.isArray(balances);
const studioVerified = typeof feeConfig?.enabled === 'boolean' && typeof authorised === 'string' && typeof signerBalance === 'bigint';
const report = {};
report.sepolia = sepoliaVerified
  ? { chain, token: USDC, decimals, payerUsdc, requiredUsdc: AMOUNT, wallets: Object.fromEntries(balances),
      minimumFundingPresent: payerUsdc >= BigInt(AMOUNT) && balances.every(([, item]) => item.ethWei > 0n) }
  : { error: 'Could not verify the Sepolia deployment and funding.' };
report.studioDev = studioVerified
  ? { chain: deployments.chainId, feesEnabled: feeConfig.enabled, supervisor: deployments.supervisor,
      authorised, matchesPinnedSigner: authorised.toLowerCase() === deployments.signer.toLowerCase(), signerBalance }
  : { error: 'Could not verify the Studio-dev deployment and signer.' };
console.log(JSON.stringify(report, (_, value) => typeof value === 'bigint' ? value.toString() : value, 2));
if (!sepoliaVerified || !studioVerified) process.exitCode = 1;
else if (!report.sepolia.minimumFundingPresent || !report.studioDev.matchesPinnedSigner || !feeConfig.enabled || signerBalance === 0n) process.exitCode = 2;
