import { createAppKit } from '@reown/appkit';
import { WagmiAdapter } from '@reown/appkit-adapter-wagmi';
import { sepolia } from '@reown/appkit/networks';
import { getAccount, watchAccount, disconnect, reconnect } from '@wagmi/core';

export function createConnector({ projectId, name, origin }) {
  if (!/^[a-f0-9]{32}$/i.test(projectId)) throw new Error('The wallet connector project is not configured yet.');
  const adapter = new WagmiAdapter({ projectId, networks: [sepolia], ssr: false });
  const modal = createAppKit({
    adapters: [adapter], networks: [sepolia], defaultNetwork: sepolia, projectId,
    metadata: { name, description: 'Evidence-bound work agreements and Sepolia testnet settlement', url: origin, icons: [origin + '/icon.svg'] },
    enableReconnect: false,
    features: { analytics: false, email: false, socials: [], swaps: false, onramp: false },
    themeMode: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    themeVariables: { '--w3m-accent': '#12866d', '--w3m-border-radius-master': '2px', '--w3m-z-index': 100 },
  });
  let opening = false;
  return {
    setTheme(theme) { modal.setThemeMode(theme); },
    close() { return modal.close(); },
    async restore() {
      await reconnect(adapter.wagmiConfig);
      const account = getAccount(adapter.wagmiConfig);
      if (!account.isConnected || !account.connector) return null;
      return { provider: await account.connector.getProvider(), name: account.connector.name };
    },
    async disconnect() { await disconnect(adapter.wagmiConfig); await modal.close(); },
    async connect() {
      if (opening) throw new Error('The wallet picker is already open.');
      opening = true;
      // An AppKit transport connection is separate from the signed Worker session.
      // Reuse it only after this explicit user action, then authenticate again.
      const existing = getAccount(adapter.wagmiConfig);
      if (existing.isConnected && existing.connector) {
        opening = false;
        return { provider: await existing.connector.getProvider(), name: existing.connector.name };
      }
      return new Promise((resolve, reject) => {
        let finished = false, wasOpen = false;
        let offAccount = () => {}, offState = () => {};
        const finish = (error, account) => {
          if (finished) return;
          finished = true; opening = false; offAccount(); offState();
          if (error) reject(error);
          else void account.connector.getProvider().then(provider => resolve({ provider, name: account.connector.name }), reject);
        };
        offAccount = watchAccount(adapter.wagmiConfig, { onChange(account) {
          if (account.isConnected && account.connector) { finish(null, account); void modal.close(); }
        } });
        offState = modal.subscribeState(state => {
          if (state.open) wasOpen = true;
          else if (wasOpen && !getAccount(adapter.wagmiConfig).isConnected) finish(new Error('Wallet connection cancelled.'));
        });
        Promise.resolve(modal.open({ view: 'Connect' })).catch(error => finish(error));
      });
    },
  };
}
