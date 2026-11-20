import { verifyCollectionReceipt } from '../src/settlement-evidence.mjs';

const expected = {
  txHash: '0x17f998a92ff0602ec490667846cab665fb02db366c410da005b87135c6f76600',
  escrowContract: '0xb2c808911e84e80156101983897da7c80e13cb47',
  escrowUid: '0x0938b107e40dc17473dacadb3b046a566e41acca42e452bdf5d1796ade5923b7',
  fulfilmentUid: '0xb74e1a541a38732e2d0cfbe129c8783b80b75fb4df0cd60bcc2a3d25727e04d0',
  token: '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238',
  beneficiary: '0x43605143ad07537ad42158d31dff51b2d035ced3',
  amount: 1_000_000n,
};
const endpoint = process.env.SEPOLIA_RPC_URL || 'https://sepolia.gateway.tenderly.co';
let requestId = 0;

async function rpc(method, params = []) {
  const id = ++requestId;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`${method} returned HTTP ${response.status}.`);
  const payload = await response.json();
  if (payload.id !== id || payload.error || !Object.hasOwn(payload, 'result')) {
    throw new Error(`${method} returned an invalid or unsuccessful RPC response.`);
  }
  return payload.result;
}

try {
  const [chain, receipt, finalizedBlock] = await Promise.all([
    rpc('eth_chainId'),
    rpc('eth_getTransactionReceipt', [expected.txHash]),
    rpc('eth_getBlockByNumber', ['finalized', false]),
  ]);
  if (!receipt?.blockNumber) throw new Error('The historical receipt is unavailable at this endpoint.');
  const canonicalBlock = await rpc('eth_getBlockByNumber', [receipt.blockNumber, false]);
  const verified = verifyCollectionReceipt(expected, { chainId: Number(chain), receipt, finalizedBlock, canonicalBlock });
  console.log(JSON.stringify({ proof: 'historical-counsel-sepolia-collection', ...verified }, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
