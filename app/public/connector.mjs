let connector;
let loading;
async function getConnector() {
  if (!loading) loading = (async () => {
    const response = await fetch('/wallet-kit/config.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Wallet connector configuration is unavailable.');
    const config = await response.json();
    if (!config.projectId) throw new Error('Reown setup is awaiting its project ID.');
    const { createConnector } = await import('/wallet-kit/reown.js');
    connector = createConnector(config);
    connector.setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
    return connector;
  })().catch(error => { loading = null; throw error; });
  return loading;
}
export async function connectWallet() { return (await getConnector()).connect(); }
export async function restoreWallet() { return (await getConnector()).restore(); }
export async function disconnectWallet() { if (connector) await connector.disconnect(); }
export function setWalletTheme(theme) { connector?.setTheme(theme); }
export function closeWalletPicker() { void connector?.close(); }
