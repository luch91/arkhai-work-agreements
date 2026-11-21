export const CHAIN_ID = 61997;
export const RPC_URL = 'https://studio-dev.genlayer.com/api';

export async function rpc(method, params = [], request = fetch) {
  const response = await request(RPC_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`${method} returned HTTP ${response.status}.`);
  const payload = await response.json();
  if (payload.id !== 1 || payload.error || !Object.hasOwn(payload, 'result')) {
    throw new Error(`${method}: ${payload.error?.message ?? 'invalid RPC response'}`);
  }
  return payload.result;
}

export async function verifyStudioNext(request = fetch) {
  const [chain, fees] = await Promise.all([
    rpc('eth_chainId', [], request),
    rpc('sim_getFeeConfig', [], request),
  ]);
  if (chain !== `0x${CHAIN_ID.toString(16)}` || typeof fees?.enabled !== 'boolean') {
    throw new Error('Studio-dev chain identity or Consensus v0.6 fee response could not be verified.');
  }
  return fees;
}
