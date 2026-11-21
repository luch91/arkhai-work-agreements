import { createTransactionKit } from '@genlayer/transaction-kit';
import { studioDevnet } from 'genlayer-js/chains';

const element = id => document.getElementById(id);
const report = message => { element('status').textContent = message; };
const hashPattern = /^0x[0-9a-f]{64}$/i;
const storageKey = 'internet-court-studio-dev-job';
let provider;
let account;
let current;

async function requireWallet() {
  if (!provider || !account) throw new Error('Connect a wallet first.');
  const [chain, accounts] = await Promise.all([
    provider.request({ method: 'eth_chainId' }),
    provider.request({ method: 'eth_accounts' }),
  ]);
  if (Number(chain) !== 61997 || accounts[0]?.toLowerCase() !== account.toLowerCase()) {
    throw new Error('Select the connected account on Studio-dev chain ID 61997.');
  }
}

element('connect').addEventListener('click', async () => {
  try {
    provider = window.ethereum;
    if (!provider) throw new Error('An EIP-1193 wallet extension is required.');
    [account] = await provider.request({ method: 'eth_requestAccounts' });
    await requireWallet();
    element('connect').textContent = `${account.slice(0, 6)}...${account.slice(-4)}`;
    element('estimate').disabled = false;
    element('track').disabled = false;
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (hashPattern.test(saved?.hash ?? '')) element('hash').value = saved.hash;
    report(saved?.id && !saved.hash ? 'A prior submission needs recovery from your wallet history.' : 'Wallet connected.');
  } catch (error) {
    report(error.message);
  }
});

element('job').addEventListener('change', () => {
  current = undefined;
  element('review').hidden = true;
  element('action').hidden = true;
});

element('operation').addEventListener('submit', async event => {
  event.preventDefault();
  const file = element('job').files[0];
  current = undefined;
  element('review').hidden = true;
  element('estimate').disabled = true;
  try {
    await requireWallet();
    const { id, operation, profile, appealRounds = 0 } = JSON.parse(await file.text());
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id ?? '') || Number(profile?.chainId) !== 61997 || profile?.version !== 1
        || !profile.measuredAt || !Number.isSafeInteger(appealRounds) || appealRounds < 0 || appealRounds > 32) {
      throw new Error('The job needs an ID, a measured Studio-dev profile and a valid appeal posture.');
    }
    if (!['deploy', 'write'].includes(operation?.kind)) throw new Error('Unknown job operation.');
    const tx = operation.kind === 'deploy'
      ? { kind: 'deploy', code: operation.code, args: operation.args }
      : { kind: 'write', address: operation.address, method: operation.functionName, args: operation.args };
    const kit = createTransactionKit({ chain: studioDevnet, provider, account, suggestions: profile });
    const userValue = BigInt(operation.payableValue ?? '0');
    if (userValue < 0n || (tx.kind === 'deploy' && userValue !== 0n)) throw new Error('Invalid payable value.');
    const quote = await kit.estimate({ userValue, overrides: { appealRounds: BigInt(appealRounds) } }, tx);
    if (quote.source !== 'developer') throw new Error('The transaction has no matching measured fee profile entry.');
    if (file !== element('job').files[0]) return;
    current = { id, kit, quote, tx };
    renderQuote(quote, tx);
    report('Review the live quote before opening your wallet.');
  } catch (error) {
    report(error.message);
  } finally {
    element('estimate').disabled = false;
  }
});

function renderQuote(quote, tx) {
  const allocation = element('allocation');
  allocation.replaceChildren();
  element('action').textContent = tx.kind === 'deploy' ? 'Deploy contract source from the job file.' : `${tx.method} on ${tx.address}`;
  element('action').hidden = false;
  for (const [name, value] of Object.entries({
    'Fee deposit': `${quote.feeValue} base units`,
    'Payable value': `${quote.userValue} base units`,
    'Total': `${quote.total} base units`,
    'Leader time units': quote.distribution.leaderTimeunitsAllocation,
    'Validator time units': quote.distribution.validatorTimeunitsAllocation,
    'Execution budget per round': quote.distribution.executionBudgetPerRound,
    'Child message budget': quote.distribution.totalMessageFees,
    'Appeal rounds': quote.distribution.appealRounds,
    'Rotations per round': quote.distribution.rotations.join(', '),
  })) {
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = name;
    detail.textContent = String(value);
    allocation.append(term, detail);
  }
  element('review').hidden = false;
  element('authorise').disabled = quote.verification.status !== 'verified';
}

element('authorise').addEventListener('click', async () => {
  if (!current) return;
  const { id, kit, quote, tx } = current;
  element('authorise').disabled = true;
  try {
    await requireWallet();
    const key = `${storageKey}:${id}`;
    if (localStorage.getItem(key)) throw new Error('This job already has a submission attempt. Track its existing transaction.');
    localStorage.setItem(key, 'pending');
    localStorage.setItem(storageKey, JSON.stringify({ id }));
    let result;
    try {
      result = await kit.submit(quote, tx);
    } catch (error) {
      if (error.code === 4001) {
        localStorage.removeItem(key);
        localStorage.removeItem(storageKey);
      }
      throw error;
    }
    if (!hashPattern.test(result.genlayerTxId)) throw new Error('The SDK did not return a GenLayer transaction hash.');
    localStorage.setItem(key, result.genlayerTxId);
    localStorage.setItem(storageKey, JSON.stringify({ id, hash: result.genlayerTxId }));
    element('hash').value = result.genlayerTxId;
    await track(kit, result.genlayerTxId);
  } catch (error) {
    report(error.message);
  } finally {
    if (current?.id === id) element('authorise').disabled = quote.verification.status !== 'verified';
  }
});

element('tracking').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    await requireWallet();
    const kit = createTransactionKit({ chain: studioDevnet, provider, account });
    await track(kit, element('hash').value);
  } catch (error) {
    report(error.message);
  }
});

async function track(kit, hash) {
  report(`Tracking ${hash}`);
  const result = await kit.track(hash, update => report(`${update.statusName ?? update.phase} · ${hash}`), { until: 'finalized' });
  const outcome = result.successful === true ? 'Succeeded' : result.successful === false ? 'Execution failed' : 'Awaiting execution result';
  report(`${result.statusName ?? result.phase} · ${outcome} · ${result.executionResultName ?? 'Unknown result'} · ${hash}`);
}
