export const SEPOLIA_CHAIN_ID = '0xaa36a7';

export async function ensureSepolia(provider) {
  if ((await provider.request({ method: 'eth_chainId' })).toLowerCase() === SEPOLIA_CHAIN_ID) return;
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: SEPOLIA_CHAIN_ID }] });
  } catch (error) {
    if (Number(error.code ?? error.data?.originalError?.code) !== 4902) throw error;
    await provider.request({ method: 'wallet_addEthereumChain', params: [{
      chainId: SEPOLIA_CHAIN_ID, chainName: 'Ethereum Sepolia',
      nativeCurrency: { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
      rpcUrls: ['https://ethereum-sepolia-rpc.publicnode.com'],
      blockExplorerUrls: ['https://sepolia.etherscan.io'],
    }] });
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: SEPOLIA_CHAIN_ID }] });
  }
  if ((await provider.request({ method: 'eth_chainId' })).toLowerCase() !== SEPOLIA_CHAIN_ID) {
    throw new Error('Switch your wallet to Ethereum Sepolia to continue.');
  }
}

export function walletError(error) {
  if (Number(error.code) === 4001) return 'Request cancelled in your wallet. Connect again when you are ready.';
  if (Number(error.code) === -32002) return 'A wallet request is already open. Check your wallet extension.';
  return error.message || 'Your wallet could not connect. Please try again.';
}

export function discoverWallets(onChange) {
  const wallets = new Map();
  const announce = event => {
    const detail = event.detail;
    if (!detail?.info?.uuid || typeof detail.info.name !== 'string' || typeof detail.provider?.request !== 'function') return;
    if (wallets.has(detail.info.uuid)) return;
    wallets.set(detail.info.uuid, { id: detail.info.uuid, name: detail.info.name, provider: detail.provider });
    onChange();
  };
  window.addEventListener('eip6963:announceProvider', announce);
  queueMicrotask(() => window.dispatchEvent(new Event('eip6963:requestProvider')));
  return () => {
    const discovered = [...wallets.values()];
    const fallbacks = window.ethereum?.providers ?? (window.ethereum ? [window.ethereum] : []);
    for (const provider of fallbacks) {
      if (typeof provider.request !== 'function' || discovered.some(item => item.provider === provider)) continue;
      discovered.push({ id: `injected-${discovered.length}`, provider,
        name: provider.isRabby ? 'Rabby' : provider.isMetaMask ? 'MetaMask' : provider.isCoinbaseWallet ? 'Coinbase Wallet' : 'Browser wallet' });
    }
    return discovered;
  };
}
