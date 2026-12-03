import { ensureSepolia } from './wallet.mjs';

export function createSession({ fetcher = fetch, storage = sessionStorage, onDisconnect = () => {}, base = '/api' } = {}) {
  let token = storage.getItem('arkhai.session');
  let identity = null;
  let provider = null;
  let unbind = () => {};
  let generation = 0;
  let connecting = false;
  const request = async (path, data) => {
    const response = await fetcher(`${base}/${path}`, {
      method: data === undefined ? 'GET' : 'POST',
      headers: { ...(token && { authorization: `Bearer ${token}` }),
        ...(data !== undefined && { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }) },
      ...(data !== undefined && { body: JSON.stringify(data) }),
    });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401 && identity) disconnect('Your sign-in expired. Connect again.');
    if (!response.ok) throw new Error(result.error || `Agreement service returned HTTP ${response.status}.`);
    return result;
  };
  const disconnect = (reason = 'Wallet disconnected.') => {
    generation++;
    unbind();
    unbind = () => {};
    provider = null;
    token = null;
    identity = null;
    storage.removeItem('arkhai.session');
    onDisconnect(reason);
  };
  const account = async () => {
    if (!provider || !identity) throw new Error('Connect and sign in with your wallet first.');
    await ensureSepolia(provider);
    const accounts = await provider.request({ method: 'eth_accounts' });
    if (accounts?.[0]?.toLowerCase() !== identity.wallet) {
      disconnect('Wallet account changed. Connect again.');
      throw new Error('Select and authenticate the intended wallet again.');
    }
    return accounts[0];
  };
  const sign = async (message, owner, selected = provider) => {
    const encoded = [...new TextEncoder().encode(message)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    return selected.request({ method: 'personal_sign', params: [`0x${encoded}`, owner] });
  };
  function bind(selected) {
    unbind();
    provider = selected;
    const accountsChanged = values => { if (values?.[0]?.toLowerCase() !== identity?.wallet) disconnect('Wallet account changed. Connect again.'); };
    const chainChanged = chain => { if (chain.toLowerCase() !== '0xaa36a7') disconnect('Wallet network changed. Connect on Sepolia again.'); };
    selected.on?.('accountsChanged', accountsChanged);
    selected.on?.('chainChanged', chainChanged);
    unbind = () => { selected.removeListener?.('accountsChanged', accountsChanged); selected.removeListener?.('chainChanged', chainChanged); };
  }
  return {
    request, disconnect,
    async evidenceFile(agreementId, evidenceId) {
      const response = await fetcher(`${base}/agreements/${encodeURIComponent(agreementId)}/file/${encodeURIComponent(evidenceId)}`, {
        headers: { ...(token && { authorization: `Bearer ${token}` }) },
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || `Evidence service returned HTTP ${response.status}.`);
      }
      return response.blob();
    },
    get hasSavedSession() { return Boolean(token); },
    async restore(selected) {
      if (!token || !selected) return null;
      const run = generation;
      const response = await request('me').catch(error => {
        if (/expired|sign in|HTTP 401/i.test(error.message)) disconnect('Your sign-in expired. Connect again.');
        throw error;
      });
      const accounts = await selected.request({ method: 'eth_accounts' });
      const chain = await selected.request({ method: 'eth_chainId' });
      if (run !== generation) return null;
      if (accounts?.[0]?.toLowerCase() !== response.wallet?.toLowerCase() || chain.toLowerCase() !== '0xaa36a7') {
        disconnect('The saved session no longer matches your wallet. Connect again.');
        return null;
      }
      identity = { id: response.id, wallet: response.wallet.toLowerCase() };
      bind(selected);
      return identity;
    },
    cancelConnect() { generation++; },
    get identity() { return identity; },
    async connect(selected) {
      if (connecting) throw new Error('A wallet connection is already in progress.');
      connecting = true;
      const run = ++generation;
      try {
        const accounts = await selected.request({ method: 'eth_requestAccounts' });
        const owner = accounts?.[0];
        if (!owner) throw new Error('Unlock your wallet and select an account.');
        await ensureSepolia(selected);
        const challenge = await request('auth/challenge', { wallet: owner });
        const signature = await sign(challenge.message, owner, selected);
        await ensureSepolia(selected);
        const active = await selected.request({ method: 'eth_accounts' });
        if (active?.[0]?.toLowerCase() !== owner.toLowerCase()) throw new Error('Wallet account changed during sign-in. Try again.');
        const signed = await request('auth/verify', { id: challenge.id, signature });
        if (generation !== run) throw new Error('Wallet connection was cancelled.');
        token = signed.token;
        identity = { id: signed.id, wallet: signed.wallet.toLowerCase() };
        storage.setItem('arkhai.session', token);
        bind(selected);
        return identity;
      } finally { connecting = false; }
    },
    async signedAction(id, action) {
      const owner = await account();
      const messages = await request(`agreements/${id}/messages`);
      if (!messages[action]) throw new Error('This action is no longer available. Refresh the record.');
      const signature = await sign(messages[action], owner);
      await account();
      return request(`agreements/${id}/${action}`, { signature });
    },
    async payment(id, step) {
      const owner = await account();
      const reserved = await request(`agreements/${id}/payment/${step}`, {});
      const job = reserved.queuedJob;
      if (!job?.id || !job.intent || job.intent.from?.toLowerCase() !== owner.toLowerCase()) throw new Error('The Worker returned an invalid transaction reservation.');
      await account();
      const { to, data, value, gas, maxFeePerGas, maxPriorityFeePerGas } = job.intent;
      let hash;
      try { hash = await provider.request({ method: 'eth_sendTransaction', params: [{ from: owner, to, data, value, gas, maxFeePerGas, maxPriorityFeePerGas }] }); }
      catch { throw new Error('The wallet did not return a transaction hash. Recover the existing reservation from wallet history before retrying.'); }
      const key = `arkhai.tx.${job.id}`;
      storage.setItem(key, hash);
      await request(`agreements/${id}/track/${job.id}`, { hash });
      storage.removeItem(key);
      return hash;
    },
  };
}
