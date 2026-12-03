import { ensureSepolia, discoverWallets, walletError, SEPOLIA_CHAIN_ID } from './wallet.mjs';

const byId = id => document.getElementById(id);
const themeKey = 'thesmia.theme';
const themeToggle = byId('theme-toggle');
function setTheme(value) {
  const theme = value === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  themeToggle.setAttribute('aria-pressed', String(theme === 'light'));
  themeToggle.setAttribute('aria-label', `Switch to ${theme === 'light' ? 'dark' : 'light'} theme`);
  themeToggle.textContent = theme === 'light' ? '☾' : '☀';
  try { localStorage.setItem(themeKey, theme); } catch { /* Storage may be unavailable. */ }
}
let preferredTheme = 'dark';
try { preferredTheme = localStorage.getItem(themeKey) || 'dark'; } catch { /* Storage may be unavailable. */ }
setTheme(preferredTheme);
themeToggle.onclick = () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
const record = byId('record');
const tokenKey = 'arkhai.session';
let token = sessionStorage.getItem(tokenKey);
let agent;
let current;
let delegate;
let busy = false;
let view = 0;
let agreements = [];
let workspaceView = 'dashboard';
let unbindWallet;

const stage = value => value.replaceAll('_', ' ');
const nodes = (tag, content, className) => {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
};

function status(text, error = false) {
  byId('status-message').textContent = text;
  byId('status').dataset.error = String(error);
}

async function api(path, options = {}) {
  const { data, key } = options;
  const response = await fetch(`/api/${path}`, {
    method: data === undefined ? 'GET' : 'POST',
    headers: { ...(token && { authorization: `Bearer ${token}` }),
      ...(data !== undefined && { 'content-type': 'application/json' }), ...(key && { 'idempotency-key': key }) },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}));
    throw new Error(failure.error || (response.status === 404
      ? 'The sign-in and agreement API is unavailable on this server. Start the app with npm run app:preview.'
      : `The agreement service returned HTTP ${response.status}. Please retry.`));
  }
  return response;
}

const request = async (path, options) => (await api(path, options)).json();
const post = (path, data = {}, key = crypto.randomUUID()) => request(path, { data, key });
const agreementPath = id => `agreements/${id}`;

async function task(button, pending, operation) {
  if (busy) return;
  busy = true;
  const keepFocus = button === byId('connect');
  if (keepFocus) button.setAttribute('aria-disabled', 'true');
  else button.disabled = true;
  status(pending);
  try { await operation(); }
  catch (error) { status(walletError(error), true); }
  finally {
    busy = false;
    if (keepFocus) button.removeAttribute('aria-disabled');
    else button.disabled = false;
  }
}

function button(label, handler, secondary = false) {
  const control = nodes('button', label, secondary ? 'secondary' : undefined);
  control.type = 'button';
  control.onclick = () => task(control, 'Working…', handler);
  return control;
}

async function walletAccounts() {
  delegate ??= getWallets()[0]?.provider;
  if (!delegate) throw new Error('Open the workspace in a browser with an Ethereum wallet.');
  const accounts = await delegate.request({ method: 'eth_requestAccounts' });
  if (!accounts?.length) throw new Error('Unlock your wallet and select an account to continue.');
  await ensureSepolia(delegate);
  byId('network-control').textContent = 'Ethereum Sepolia';
  return accounts;
}

async function activeWallet() {
  const [connected] = await walletAccounts();
  if (connected?.toLowerCase() !== agent.wallet) throw new Error('Select the wallet you signed in with.');
  return connected;
}

const sign = (message, owner) => {
  const bytes = Array.from(new TextEncoder().encode(message), byte => byte.toString(16).padStart(2, '0')).join('');
  return delegate.request({ method: 'personal_sign', params: [`0x${bytes}`, owner] });
};

const getWallets = discoverWallets(() => { if (byId('wallet-dialog').open && !agent && !busy) renderWalletOptions(); });

function clearSession(message = 'Wallet disconnected.') {
  view++;
  token = null;
  agent = null;
  current = null;
  agreements = [];
  byId('workspace-summary').hidden = true;
  unbindWallet?.();
  unbindWallet = null;
  delegate = null;
  sessionStorage.removeItem(tokenKey);
  byId('connect').textContent = '◈ Connect wallet';
  byId('intro').hidden = false;
  byId('agreements').replaceChildren(empty('Connect to view your agreements.'));
  byId('wallet-dialog').close();
  renderDashboard();
  status(message);
}

function bindWallet(provider) {
  unbindWallet?.();
  const accountsChanged = accounts => {
    if (agent && accounts[0]?.toLowerCase() !== agent.wallet) clearSession('Wallet account changed. Connect again with the selected account.');
  };
  const chainChanged = chainId => {
    byId('network-control').textContent = chainId.toLowerCase() === SEPOLIA_CHAIN_ID ? 'Ethereum Sepolia' : 'Switch to Sepolia';
    if (chainId.toLowerCase() !== SEPOLIA_CHAIN_ID) status('Your wallet is on another network. Switch to Ethereum Sepolia before continuing.', true);
  };
  provider.on?.('accountsChanged', accountsChanged);
  provider.on?.('chainChanged', chainChanged);
  unbindWallet = () => {
    provider.removeListener?.('accountsChanged', accountsChanged);
    provider.removeListener?.('chainChanged', chainChanged);
  };
}

async function connectWallet(wallet, control) {
  await task(control, 'Connecting wallet…', async () => {
    delegate = wallet.provider;
    byId('wallet-feedback').textContent = 'Confirm the connection and Sepolia network in your wallet.';
    try {
      const [owner] = await walletAccounts();
      byId('wallet-feedback').textContent = 'Sign the connection message in your wallet.';
      const { id, message } = await post('auth/challenge', { wallet: owner });
      const signature = await sign(message, owner);
      await ensureSepolia(delegate);
      const signed = await post('auth/verify', { id, signature });
      token = signed.token;
      sessionStorage.setItem(tokenKey, token);
      agent = { id: signed.id, wallet: signed.wallet };
      bindWallet(delegate);
      byId('wallet-dialog').close();
      await enter();
    } catch (error) {
      byId('wallet-feedback').textContent = walletError(error);
      throw error;
    }
  });
}

function renderWalletOptions() {
  const options = byId('wallet-options');
  const wallets = getWallets();
  options.replaceChildren(...wallets.map(wallet => {
    const control = nodes('button', undefined, 'wallet-option');
    control.type = 'button';
    control.append(nodes('span', wallet.name.slice(0, 1), 'wallet-monogram'), nodes('strong', wallet.name), nodes('span', 'Detected', 'wallet-detected'));
    control.onclick = () => { if (!busy) void connectWallet(wallet, control); };
    return control;
  }));
  if (!wallets.length) options.append(empty('No wallet detected. Open this page in a wallet-enabled browser or install an Ethereum wallet extension, then refresh.'));
}

byId('connect').onclick = () => {
  if (busy) return;
  byId('wallet-feedback').textContent = '';
  byId('wallet-account').hidden = !agent;
  byId('wallet-options').hidden = Boolean(agent);
  byId('wallet-description').hidden = Boolean(agent);
  byId('wallet-title').textContent = agent ? 'Connected wallet' : 'Connect a wallet';
  if (agent) byId('wallet-address').textContent = agent.wallet;
  else renderWalletOptions();
  byId('wallet-dialog').showModal();
  window.dispatchEvent(new Event('eip6963:requestProvider'));
};
byId('wallet-close').onclick = () => { if (!busy) byId('wallet-dialog').close(); };
byId('wallet-dialog').addEventListener('cancel', event => { if (busy) event.preventDefault(); });
byId('wallet-dialog').addEventListener('keydown', event => {
  if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
  const controls = [...event.currentTarget.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')]
    .filter(control => control.getClientRects().length > 0);
  const first = controls[0];
  const last = controls.at(-1);
  if (!first) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});
byId('disconnect').onclick = () => { if (!busy) clearSession(); };
byId('network-control').onclick = () => {
  if (!delegate) { byId('connect').click(); return; }
  void task(byId('network-control'), 'Switching to Ethereum Sepolia…', () => ensureSepolia(delegate));
};

async function enter() {
  byId('connect').textContent = `${agent.wallet.slice(0, 7)}…${agent.wallet.slice(-5)}`;
  byId('intro').hidden = true;
  byId('workspace').hidden = false;
  status('Loading agreements…');
  const list = await loadList();
  if (!current && list.length) await open(list[0].id);
  else if (!current) renderDashboard();
  status('Signed in.');
}

async function loadList() {
  const list = await request('agreements');
  agreements = list;
  renderWorkspaceSummary();
  byId('agreements').replaceChildren(...list.map(item => {
    const label = item.version.terms.task.length > 72 ? `${item.version.terms.task.slice(0, 69)}…` : item.version.terms.task;
    const control = button(label, () => open(item.id), true);
    control.append(nodes('small', stage(item.state)));
    control.setAttribute('aria-current', String(item.id === current));
    return control;
  }));
  if (!list.length) byId('agreements').append(empty('No agreements yet.'));
  return list;
}

const agreementGroups = [
  ['Active agreements', item => !['settled', 'refunded', 'declined'].includes(item.state)],
  ['Awaiting acceptance', item => item.state === 'proposed'],
  ['Funded work', item => item.state === 'funded'],
  ['Submitted fulfilments', item => ['fulfilment_pending', 'under_review'].includes(item.state)],
  ['Open disputes', item => Boolean(item.dispute) && !['settled', 'refunded'].includes(item.state)],
  ['Pending decisions', item => ['assessment_pending', 'manual_review'].includes(item.state)],
  ['Awaiting settlement', item => ['release_ready', 'arbitrated', 'refund_ready', 'refund_claimed', 'refund_authorised'].includes(item.state)],
  ['Completed settlements', item => ['settled', 'refunded'].includes(item.state)],
];

function renderWorkspaceSummary() {
  const summary = byId('workspace-summary');
  summary.hidden = !agent;
  summary.replaceChildren(...agreementGroups.map(([label, matches]) => {
    const control = nodes('button', undefined, 'summary-control');
    control.type = 'button';
    const count = agreements.filter(matches).length;
    control.append(nodes('span', `${label}: `), nodes('strong', String(count)));
    control.setAttribute('aria-label', `${label}: ${count}`);
    control.onclick = () => { if (!busy) renderAgreementOverview(label, matches); };
    return control;
  }));
}

function renderAgreementOverview(title = 'All agreements', matches = () => true) {
  view++;
  const header = nodes('div', undefined, 'record-heading');
  header.append(nodes('p', 'WORKSPACE OVERVIEW', 'eyebrow'), nodes('h2', title));
  const list = nodes('div', undefined, 'agreement-overview-list');
  for (const item of agreements.filter(matches)) {
    const control = button(item.version.terms.task, () => open(item.id), true);
    control.append(nodes('span', stage(item.state), 'overview-state'), nodes('small', `Version ${item.version.number} · Revision ${item.revision}`));
    list.append(control);
  }
  if (!list.childElementCount) list.append(empty('No agreements in this category.'));
  const recent = section('Recent activity', empty('Loading persisted events…'));
  record.replaceChildren(header, section('Agreement records', list), recent);
  const sequence = view;
  const recentAgreements = agreements.slice(0, 20);
  void Promise.allSettled(recentAgreements.map(item => request(agreementPath(item.id)))).then(results => {
    if (sequence !== view) return;
    const events = results.flatMap((result, index) => result.status === 'fulfilled'
      ? result.value.events.map(event => ({ ...event, agreement: recentAgreements[index] })) : []);
    events.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    const history = nodes('ol', undefined, 'overview-activity');
    for (const event of events.slice(0, 12)) {
      const row = nodes('li');
      row.append(nodes('strong', stage(event.action)), nodes('p', event.agreement.version.terms.task),
        nodes('p', `${new Date(event.created_at).toLocaleString()} · ${event.actor}`, 'muted'),
        button('Open agreement', () => open(event.agreement.id), true));
      history.append(row);
    }
    recent.replaceChildren(nodes('h3', 'Recent activity'), events.length ? history : empty('No persisted events are available.'));
    if (results.some(result => result.status === 'rejected')) recent.append(empty('Some agreement activity could not be loaded. Refresh to retry.'));
    if (agreements.length > 20) recent.append(empty('Recent activity covers the first 20 agreements in this list.'));
  });
}

function renderDashboard() {
  const header = nodes('div', undefined, 'record-heading dashboard-record-heading');
  header.append(nodes('p', agent ? 'YOUR WORKSPACE' : 'WORKSPACE OVERVIEW', 'eyebrow'),
    nodes('h2', workspaceView === 'dashboard' ? 'Agreement operations' : { details: 'Agreements', evidence: 'Evidence workspace', settlement: 'Settlement review', history: 'Activity ledger' }[workspaceView]),
    empty(agent ? 'Select an agreement or start a new draft.' : 'Your agreements, evidence and payments in one workspace.'));
  const grid = nodes('div', undefined, 'dashboard-grid');
  for (const [key, title, description, label] of [
    ['details', 'Agreements', 'Define the scope, parties and acceptance criteria. Review signed terms before work begins.', 'Review agreements'],
    ['evidence', 'Evidence & decisions', 'Review submissions against the accepted criteria. Keep the source and its verification together.', 'Open evidence'],
    ['settlement', 'Payment authorisation', 'Track funding, review the decision and confirm each settlement from the authorised wallet.', 'Review settlements'],
  ]) {
    const panel = section(title, nodes('p', agent ? 'No agreement selected' : 'Wallet not connected', 'panel-kicker'), nodes('p', description, 'muted'));
    const control = nodes('button', label, 'secondary feature-action');
    control.type = 'button';
    control.onclick = () => navigateWorkspace(key);
    panel.append(control);
    grid.append(panel);
  }
  const ledger = section('Verification record', dataList([
    ['Accepted terms', 'Awaiting an agreement'], ['Evidence snapshot', 'No record selected'],
    ['Decision', 'No decision selected'], ['Settlement receipt', 'No receipt selected'],
  ]));
  ledger.classList.add('empty-ledger');
  const network = section('Network & access', dataList([['Payments', 'Ethereum Sepolia'], ['Assessments', 'GenLayer Studio-dev'], ['Access', agent ? 'Wallet connected' : 'Connect a wallet']]));
  network.append(nodes('p', '1 test USDC per agreement. Payment always requires separate authorisation.', 'payment-notice'));
  const bottom = nodes('div', undefined, 'dashboard-bottom');
  bottom.append(ledger, network);
  if (workspaceView !== 'dashboard') {
    const selected = section('Workspace access', empty(agent ? 'This wallet has no agreement to show in this workspace yet.' : 'Connect your wallet to view records and the actions available to your role.'));
    const access = nodes('button', agent ? 'Draft an agreement' : 'Connect wallet');
    access.type = 'button';
    access.onclick = () => agent ? editor() : byId('connect').click();
    selected.append(access);
    record.replaceChildren(header, selected, grid, bottom);
  } else record.replaceChildren(header, grid, bottom);
}

async function navigateWorkspace(key) {
  if (busy) return;
  workspaceView = key;
  for (const control of byId('workspace-navigation').querySelectorAll('button')) {
    if (control.dataset.view === key) control.setAttribute('aria-current', 'page');
    else control.removeAttribute('aria-current');
  }
  if (agent && agreements.length) {
    if (key === 'dashboard') { renderAgreementOverview(); return; }
    await task(byId('workspace-navigation').querySelector(`[data-view="${key}"]`), 'Loading workspace…', async () => {
      await open(current ?? agreements[0].id);
      if (key !== 'dashboard') byId(`panel-${key}`)?.scrollIntoView({ block: 'start' });
    });
  } else renderDashboard();
}
byId('workspace-navigation').onclick = event => {
  const control = event.target.closest('button[data-view]');
  if (control) void navigateWorkspace(control.dataset.view);
};

function localTime(date) {
  const instant = new Date(date);
  return new Date(instant.valueOf() - instant.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const splitLines = value => value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);

function editor(agreement) {
  view++;
  const form = byId('terms-form').content.firstElementChild.cloneNode(true);
  const submit = form.querySelector('button');
  const fields = form.elements;
  if (agreement) {
    form.querySelector('.counterparty').hidden = true;
    fields.fulfiller.value = agreement.fulfiller;
    const { terms } = agreement.version;
    for (const name of ['task', 'evidenceRequirements', 'disputeProcedure']) fields[name].value = terms[name];
    for (const name of ['deliverables', 'criteria']) fields[name].value = terms[name].join('\n');
    for (const name of ['deadline', 'expiry']) fields[name].value = localTime(terms[name]);
    fields.settlementMode.value = terms.settlementMode ?? '';
    submit.textContent = 'Save revised draft';
  }
  form.onsubmit = event => {
    event.preventDefault();
    void task(submit, 'Saving draft…', async () => {
      const values = Object.fromEntries(new FormData(form));
      if (!values.settlementMode) delete values.settlementMode;
      for (const name of ['deliverables', 'criteria']) values[name] = splitLines(values[name]);
      for (const name of ['deadline', 'expiry']) values[name] = new Date(values[name]).toISOString();
      if (agreement?.version.terms.settlementMode) values.settlementMode = agreement.version.terms.settlementMode;
      const result = await post(agreement ? `${agreementPath(agreement.id)}/revise` : 'agreements', values);
      await open(result.id);
    });
  };
  record.replaceChildren(nodes('h2', agreement ? 'Revise agreement' : 'Draft an agreement'), form);
}

byId('new').onclick = () => {
  if (!busy) agent ? editor() : byId('connect').click();
};

function section(title, ...contents) {
  const block = nodes('section', undefined, 'section');
  block.append(nodes('h3', title), ...contents);
  return block;
}

function lifecycleSection(key, title, ...contents) {
  const block = section(title, ...contents);
  block.id = `panel-${key}`;
  return block;
}

function lifecycleNavigation() {
  const navigation = nodes('nav', undefined, 'lifecycle-navigation');
  navigation.setAttribute('aria-label', 'Agreement workflow');
  for (const [key, label] of [['overview', 'Overview'], ['details', 'Agreement details'], ['activity', 'Agent activity'],
    ['evidence', 'Evidence submission'], ['dispute', 'Dispute centre'], ['settlement', 'Settlement'], ['history', 'Audit history']]) {
    const link = nodes('a', label);
    link.href = `#panel-${key}`;
    navigation.append(link);
  }
  return navigation;
}

function copyValue(value, label = 'Copy') {
  const control = nodes('button', label, 'secondary compact');
  control.type = 'button';
  control.onclick = async () => {
    await navigator.clipboard.writeText(value);
    status(`${label} copied.`);
  };
  return control;
}

function empty(text) {
  return nodes('p', text, 'muted');
}

function referenceValue(label, value, explorer) {
  const row = nodes('div', undefined, 'reference-value');
  row.append(nodes('strong', label), nodes('code', value), copyValue(value, `Copy ${label.toLowerCase()}`));
  if (explorer) {
    const link = nodes('a', 'Open explorer');
    link.href = explorer;
    link.target = '_blank';
    link.rel = 'noreferrer';
    row.append(link);
  }
  return row;
}

const sepoliaTransaction = hash => `https://sepolia.etherscan.io/tx/${hash}`;
const studioTransaction = hash => `https://explorer-studio-dev.genlayer.com/tx/${hash}`;

function dataList(pairs) {
  const list = nodes('dl');
  for (const [label, value] of pairs) list.append(nodes('dt', label), nodes('dd', value));
  return list;
}

function bullets(items) {
  const list = nodes('ul');
  list.append(...items.map(item => nodes('li', item)));
  return list;
}

function actionLinks(agreement, jobs) {
  const path = agreementPath(agreement.id);
  const payer = agent.wallet === agreement.payer;
  const fulfiller = agent.wallet === agreement.fulfiller;
  const oracle = agent.wallet === agreement.oracle;
  const controls = nodes('div', undefined, 'actions');
  const mutate = async (action, input = {}) => {
    await post(`${path}/${action}`, input);
    await open(agreement.id);
  };
  const signed = (label, action) => button(label, async () => {
    const owner = await activeWallet();
    const messages = await request(`${path}/messages`);
    if (!messages[action]) throw new Error('This action changed. Reload the agreement.');
    await mutate(action, { signature: await sign(messages[action], owner) });
  });
  const pay = (label, step) => {
    if (jobs.some(job => job.kind === `payment:${step}` && !job.receipt?.reverted)) return;
    controls.append(button(label, () => startPayment(agreement, step)));
  };
  if (payer && agreement.state === 'draft') controls.append(signed('Sign and propose', 'propose'), button('Edit draft', () => editor(agreement), true));
  if (payer && ['proposed', 'declined'].includes(agreement.state)) controls.append(button('Revise terms', () => editor(agreement), true));
  if (fulfiller && agreement.state === 'proposed') controls.append(signed('Sign and accept', 'accept'),
    button('Decline proposal', () => mutate('decline'), true));
  if (payer && agreement.state === 'accepted') pay('Approve 1 test USDC', 'approve');
  if (payer && agreement.state === 'token_approved') pay('Fund escrow', 'fund');
  if (fulfiller && agreement.state === 'funded') {
    controls.append(button('Submit fulfilment', () => textForm('Submit fulfilment', [
      ['statement', 'Completion statement'], ['deliverables', 'Deliverable references, one per line'],
    ], values => mutate('fulfil', { ...values, deliverables: splitLines(values.deliverables) }), agreement.id)));
  }
  if (fulfiller && agreement.state === 'fulfilment_pending') pay('Attest fulfilment on Sepolia', 'fulfilment');
  if ((payer || fulfiller) && ['fulfilment_pending', 'under_review'].includes(agreement.state)) {
    controls.append(button('Add evidence', () => evidenceForm(agreement, mutate), true));
  }
  if (payer && agreement.state === 'under_review') controls.append(signed('Sign and accept fulfilment', 'accept-work'),
    button('Open dispute', () => textForm('Open dispute', [['objection', 'What did the fulfilment miss?']],
      values => mutate('dispute', values), agreement.id), true));
  if (fulfiller && agreement.state === 'disputed') controls.append(button('Respond and submit for assessment', () =>
    textForm('Respond to dispute', [['response', 'Response to the objection']], values => mutate('respond', values), agreement.id)));
  if (oracle && agreement.state === 'release_ready') pay('Authorise Alkahest release', 'arbitrate');
  if (fulfiller && agreement.state === 'arbitrated') pay('Collect test USDC', 'collect');
  const expired = Date.now() >= Date.parse(agreement.version.terms.expiry);
  if (!expired && agreement.version.terms.settlementMode === 'rejection-refund') {
    if (payer && agreement.state === 'refund_ready') pay('Record payer refund claim', 'refund-claim');
    if (oracle && agreement.state === 'refund_claimed') pay('Authorise refund after rejection', 'authorise-refund');
    if (payer && agreement.state === 'refund_authorised') pay('Return 1 test USDC to payer', 'refund-on-rejection');
  }
  if (payer && expired && ['funded', 'fulfilment_pending', 'under_review', 'refund_ready', 'refund_claimed',
    'refund_authorised', 'manual_review', 'release_ready', 'arbitrated'].includes(agreement.state)) pay('Reclaim expired escrow', 'refund');
  return controls;
}

async function startPayment(agreement, step) {
  const owner = await activeWallet();
  const reserved = await post(`${agreementPath(agreement.id)}/payment/${step}`);
  const job = reserved.queuedJob;
  const { to, data, value, gas, maxFeePerGas, maxPriorityFeePerGas } = job.intent;
  let hash;
  try {
    hash = await delegate.request({ method: 'eth_sendTransaction', params: [{ from: owner, to, data, value, gas, maxFeePerGas, maxPriorityFeePerGas }] });
  } catch {
    await open(agreement.id);
    throw new Error('The wallet did not return a hash. Check the wallet history for this reservation.');
  }
  const recoveryKey = `arkhai.tx.${job.id}`;
  sessionStorage.setItem(recoveryKey, hash);
  await post(`${agreementPath(agreement.id)}/track/${job.id}`, { hash });
  sessionStorage.removeItem(recoveryKey);
  await open(agreement.id);
}

function textForm(title, fields, save, id) {
  view++;
  const form = nodes('form');
  for (const [name, label] of fields) {
    const field = nodes('label', label);
    const input = nodes('textarea');
    input.name = name;
    input.required = true;
    field.append(input);
    form.append(field);
  }
  attachForm(form, title, save, id);
}

function attachForm(form, title, save, id) {
  const submit = nodes('button', title);
  const cancel = button('Return to agreement', () => open(id), true);
  submit.type = 'submit';
  const actions = nodes('div', undefined, 'actions');
  actions.append(submit, cancel);
  form.append(actions);
  form.onsubmit = event => {
    event.preventDefault();
    void task(submit, 'Saving…', () => save(Object.fromEntries(new FormData(form))));
  };
  record.replaceChildren(nodes('h2', title), form);
}

function evidenceForm(agreement, mutate) {
  view++;
  const form = nodes('form');
  const label = nodes('label', 'Evidence type');
  const select = nodes('select');
  select.name = 'type';
  for (const [value, title] of [['source', 'Source file'], ['pull-request', 'Pull request'], ['ci-run', 'CI run'],
    ['test-report', 'Test report'], ['staging', 'Staging evidence'], ['statement', 'Statement']]) {
    const option = nodes('option', title);
    option.value = value;
    select.append(option);
  }
  label.append(select);
  form.append(label);
  const applicable = agreement.evidence.filter(item => item.submittedBy === agent.wallet && !item.supersededBy);
  if (applicable.length) {
    const field = nodes('label', 'Correct an earlier submission');
    const previous = nodes('select');
    previous.name = 'supersedes';
    const placeholder = nodes('option', 'Add as new evidence');
    placeholder.value = '';
    previous.append(placeholder);
    for (const item of applicable) {
      const option = nodes('option', `${item.type} · ${item.source} · ${new Date(item.submittedAt).toLocaleString()}`);
      option.value = item.id;
      previous.append(option);
    }
    field.append(previous);
    form.append(field);
  }
  for (const [name, title, type] of [['repository', 'Public GitHub repository (owner/name)', 'text'],
    ['commitSha', 'Full Git commit SHA', 'text'], ['path', 'File path at that commit', 'text'],
    ['number', 'Pull request number or CI run ID', 'text'], ['file', 'Private file, up to 256 KiB', 'file']]) {
    const field = nodes('label', title);
    const input = nodes('input');
    input.type = type;
    input.name = name;
    field.append(input);
    form.append(field);
  }
  attachForm(form, 'Save evidence', async values => {
    const { file, ...data } = values;
    if (file.size) {
      if (file.size > 262144) throw new Error('Choose a private file up to 256 KiB.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      let encoded = '';
      for (const value of bytes) encoded += String.fromCharCode(value);
      data.content = btoa(encoded);
      data.filename = file.name;
    }
    await mutate('evidence', data);
  }, agreement.id);
}

function jobList(jobs, agreement) {
  const list = nodes('ul');
  for (const job of jobs) {
    const item = nodes('li', `${job.kind.replace('payment:', '')}: ${job.status}`);
    if (job.last_error) item.append(nodes('p', job.last_error, 'muted'));
    if (job.tx_hash) item.append(referenceValue('Transaction', job.tx_hash,
      job.kind === 'assessment' ? studioTransaction(job.tx_hash) : sepoliaTransaction(job.tx_hash)));
    if (job.status === 'pending' && job.kind.startsWith('payment:') && !job.tx_hash && agent.wallet === job.signer) {
      item.append(button('Recover transaction hash', () => textForm('Track Sepolia transaction', [['hash', 'Transaction hash from the signing wallet']],
        async values => {
          const key = `arkhai.tx.${job.id}`;
          await post(`${agreementPath(agreement.id)}/track/${job.id}`, { hash: values.hash.trim() || sessionStorage.getItem(key) });
          sessionStorage.removeItem(key);
          await open(agreement.id);
        }, agreement.id), true));
    }
    if (job.kind === 'assessment' && job.status === 'blocked' && !job.tx_hash
      && agreement.state === 'assessment_pending' && agent.wallet === agreement.oracle) {
      item.append(button('Recover assessment hash', () => textForm('Track Studio-dev transaction', [['hash', 'Studio-dev transaction hash']],
        async values => {
          await post(`${agreementPath(agreement.id)}/resume-assessment`, { hash: values.hash.trim() });
          await open(agreement.id);
        }, agreement.id), true));
    }
    list.append(item);
  }
  return list;
}

function reviewConsole(agreement, jobs) {
  const grid = nodes('div', undefined, 'review-grid');
  const { terms } = agreement.version;
  let review;
  if (agreement.decision) {
    const decision = agreement.decision;
    review = section('Decision', nodes('p', decision.outcome), nodes('p', decision.reason));
    const findings = nodes('ol', undefined, 'criteria-list');
    for (const item of decision.findings) {
      const row = nodes('li');
      row.append(nodes('strong', `Criterion ${item.criterion}`),
        nodes('p', terms.criteria[item.criterion - 1] ?? 'See accepted terms'),
        nodes('p', item.finding), nodes('p', item.limitation, 'muted'));
      if (item.result) row.prepend(nodes('span', stage(item.result), 'finding-result'));
      for (const evidence of item.evidence ?? []) {
        const link = nodes('a', `Cited evidence · ${evidence.id ?? 'View record'}`, 'finding-citation');
        link.href = '#panel-evidence';
        row.append(link);
      }
      findings.append(row);
    }
    review.append(findings);
    if (decision.txHash) review.append(referenceValue('Counsel transaction', decision.txHash, studioTransaction(decision.txHash)));
  } else if (agreement.acceptance) {
    review = section('Payer acceptance', nodes('p', 'Work accepted by the payer', 'decision-headline'),
      empty('The payer signed acceptance of the submitted fulfilment. This is a direct acceptance, not a Counsel adjudication.'),
      dataList([['Accepted by', agreement.acceptance.wallet], ['Accepted at', new Date(agreement.acceptance.at).toLocaleString()]]));
  } else {
    const criteria = nodes('ol', undefined, 'criteria-list');
    for (const criterion of terms.criteria) criteria.append(nodes('li', criterion));
    review = section('Acceptance criteria', empty('The agreed criteria define what the submitted work must prove.'), criteria);
  }
  const role = agent.wallet === agreement.payer ? 'Payer' : agent.wallet === agreement.fulfiller ? 'Fulfiller' : 'Oracle';
  const payment = section('Payment and authorisation', nodes('p', '1 test USDC', 'payment-amount'),
    empty(agreement.settlement ? 'Settlement receipt recorded' : agreement.escrow ? 'Funding verified on Sepolia' : 'No verified funding recorded'),
    dataList([['Payment network', 'Ethereum Sepolia'], ['Assessment network', 'GenLayer Studio-dev']]),
    nodes('p', `Your role / ${role}`, 'role-label'));
  const actions = actionLinks(agreement, jobs);
  payment.append(actions.childElementCount ? actions : empty('No action is available to your role at this stage.'));
  payment.append(nodes('p', agreement.settlement
    ? 'See the settlement record below for the transaction and receipt.'
    : 'Payment requires a separate wallet confirmation from the authorised participant. A decision alone does not release funds.', 'payment-notice'));
  grid.append(review, payment);
  return grid;
}

function verificationRecord(agreement) {
  const accepted = Boolean(agreement.signatures?.fulfiller);
  const frozen = Boolean(agreement.dispute?.frozen?.hash);
  const reviewRequired = agreement.state === 'manual_review' || agreement.decision?.outcome === 'INDETERMINATE';
  const entries = [
    ['Accepted terms', accepted ? `Signed · version ${agreement.version.number}` : 'Awaiting acceptance', accepted],
    ['Evidence snapshot', frozen ? 'Frozen snapshot recorded' : 'No frozen snapshot recorded', frozen],
    ['Counsel decision', reviewRequired ? 'Review required' : agreement.decision ? 'Decision recorded' : agreement.acceptance ? 'Direct payer acceptance' : 'Awaiting decision', Boolean(agreement.decision) && !reviewRequired],
    ['Settlement receipt', agreement.settlement ? 'Verified receipt recorded' : 'No verified receipt recorded', Boolean(agreement.settlement)],
  ];
  const list = nodes('dl', undefined, 'verification-list');
  for (const [label, value, complete] of entries) {
    const row = nodes('div', undefined, 'verification-row');
    const result = nodes('dd', value);
    result.dataset.complete = String(complete);
    row.append(nodes('dt', label), result);
    list.append(row);
  }
  const panel = section('Verification record', list);
  if (frozen) panel.append(referenceValue('Frozen snapshot', agreement.dispute.frozen.hash));
  return panel;
}

function disputePanel(agreement, jobs) {
  const dispute = agreement.dispute;
  const panel = lifecycleSection('dispute', 'Dispute centre', dispute ? nodes('p', dispute.objection)
    : empty('No dispute has been opened.'), dispute ? nodes('p', dispute.response ?? 'Awaiting the fulfiller response.', 'muted') : empty(''));
  if (!dispute) return panel;
  if (dispute.opening?.hash) panel.append(referenceValue('Opening commitment', dispute.opening.hash));
  if (dispute.frozen?.hash) panel.append(referenceValue('Frozen snapshot', dispute.frozen.hash));
  const assessment = jobs.filter(job => job.kind === 'assessment').at(-1);
  let intent = {};
  try { intent = typeof assessment?.intent === 'string' ? JSON.parse(assessment.intent) : assessment?.intent ?? {}; } catch { /* A malformed job remains visible for recovery below. */ }
  if (assessment) panel.append(nodes('h3', 'Assessment progress'), dataList([
    ['Job', assessment.id], ['Status', assessment.status], ['Stage', intent.phase ?? 'Queued'],
  ]));
  const signals = agreement.decision?.assessments ?? intent.receipts ?? {};
  for (const [key, title] of [['dissensus', 'Penumbra DissensusOracle'], ['open', 'Penumbra EscalatingVerdict opening'], ['resolve', 'Penumbra EscalatingVerdict result']]) {
    const signal = signals[key];
    if (!signal) continue;
    panel.append(nodes('h3', title), dataList([
      ['Chain', String(signal.chainId ?? 'Recorded in receipt')], ['Record', String(signal.recordId ?? 'Recorded in receipt')],
    ]));
    if (signal.hash) panel.append(referenceValue('Signal transaction', signal.hash, studioTransaction(signal.hash)));
    if (signal.address) panel.append(referenceValue('Signal contract', signal.address));
    if (signal.evidenceHash) panel.append(referenceValue('Bound evidence', signal.evidenceHash));
    if (signal.result && typeof signal.result === 'object') {
      const fields = ['verdict', 'contested', 'dissensus_milli', 'sample_size', 'stake', 'tier'];
      panel.append(dataList(fields.filter(field => signal.result[field] !== undefined)
        .map(field => [stage(field), String(signal.result[field])])));
    } else if (signal.result !== undefined) panel.append(nodes('p', `Result: ${signal.result}`));
  }
  if (!Object.keys(signals).length) panel.append(empty('No verified Penumbra signal has been recorded yet.'));
  panel.append(nodes('p', 'Penumbra signals inform Counsel. They do not authorise payment.', 'payment-notice'));
  if (agreement.decision) {
    panel.append(nodes('h3', 'Counsel adjudication'), dataList([
      ['Outcome', agreement.decision.outcome], ['Network', String(agreement.decision.chainId ?? 'See decision receipt')],
    ]));
    if (agreement.decision.inputHash) panel.append(referenceValue('Canonical input', agreement.decision.inputHash));
    if (agreement.decision.txHash) panel.append(referenceValue('Decision transaction', agreement.decision.txHash, studioTransaction(agreement.decision.txHash)));
  }
  if (agreement.decisionHistory?.length) {
    const history = nodes('details');
    history.append(nodes('summary', 'Previous decisions'));
    for (const decision of agreement.decisionHistory) {
      history.append(nodes('p', `${decision.outcome}: ${decision.reason}`));
      if (decision.txHash) history.append(referenceValue('Prior decision', decision.txHash, studioTransaction(decision.txHash)));
    }
    panel.append(history);
  }
  return panel;
}

async function open(id) {
  const sequence = ++view;
  current = id;
  const path = agreementPath(id);
  const { agreement, jobs, events } = await request(path);
  if (sequence !== view) return;
  const terms = agreement.version.terms;
  const heading = nodes('div', undefined, 'record-heading');
  const identifier = nodes('div', undefined, 'identifier');
  identifier.append(nodes('code', id), copyValue(id, 'Copy agreement ID'));
  const state = nodes('p', stage(agreement.state), 'stage');
  state.dataset.tone = ['settled', 'refunded'].includes(agreement.state) ? 'complete'
    : ['draft', 'proposed', 'declined'].includes(agreement.state) ? 'neutral' : 'pending';
  heading.append(nodes('p', 'AGREEMENT RECORD', 'eyebrow'), state,
    nodes('h2', ['release_ready', 'arbitrated', 'settled', 'refund_ready', 'refund_claimed', 'refund_authorised', 'refunded'].includes(agreement.state) ? 'Settlement review' : 'Agreement review'),
    nodes('p', terms.task, 'agreement-title'), identifier);
  const timeline = nodes('ol', undefined, 'timeline');
  for (const event of events.slice().reverse()) {
    const line = nodes('li');
    line.append(nodes('strong', `Revision ${event.revision} · ${stage(event.action)}`),
      nodes('div', `${new Date(event.created_at).toLocaleString()} · ${event.actor}`, 'muted'),
      nodes('code', event.request_key), nodes('code', event.request_hash));
    timeline.append(line);
  }
  const panels = [heading, lifecycleNavigation(), reviewConsole(agreement, jobs), verificationRecord(agreement), lifecycleSection('overview', 'Overview', dataList([
    ['Persisted state', stage(agreement.state)], ['Revision', String(agreement.revision)],
    ['Payer agent', agreement.payer], ['Fulfiller agent', agreement.fulfiller], ['Oracle agent', agreement.oracle],
  ])), lifecycleSection('details', agreement.signatures?.fulfiller ? 'Accepted agreement details' : 'Agreement details', dataList([
    ['Version', String(agreement.version.number)], ['Terms hash', agreement.version.hash], ['Payer', agreement.payer],
    ['Fulfiller', agreement.fulfiller], ['Delivery', new Date(terms.deadline).toLocaleString()], ['Expiry', new Date(terms.expiry).toLocaleString()],
    ['Payment', '1 test USDC on Sepolia'], ['Evidence required', terms.evidenceRequirements], ['Dispute procedure', terms.disputeProcedure],
  ]), nodes('h3', 'Deliverables'), bullets(terms.deliverables), nodes('h3', 'Acceptance criteria'), bullets(terms.criteria))];
  if (agreement.escrow) panels.push(section('Verified escrow', referenceValue('Escrow UID', agreement.escrow.uid),
    referenceValue('Funding transaction', agreement.escrow.hash, sepoliaTransaction(agreement.escrow.hash))));
  if (agreement.fulfilment) panels.push(section('Fulfilment', nodes('p', agreement.fulfilment.statement),
    bullets(agreement.fulfilment.deliverables), referenceValue('Fulfilment hash', agreement.fulfilment.hash),
    ...(agreement.fulfilment.uid ? [referenceValue('Fulfilment UID', agreement.fulfilment.uid)] : [])));
  const agentActivity = nodes('ul');
  for (const walletAddress of [agreement.payer, agreement.fulfiller, agreement.oracle]) {
    const role = walletAddress === agreement.payer ? 'payer' : walletAddress === agreement.fulfiller ? 'fulfiller' : 'oracle';
    const count = events.filter(event => event.actor === walletAddress).length;
    agentActivity.append(nodes('li', `${role}: ${walletAddress} · ${count} persisted action${count === 1 ? '' : 's'}`));
  }
  panels.push(lifecycleSection('activity', 'Agent activity', agentActivity));
  let evidencePanel = empty('No evidence has been submitted. Eligible participants can use the available evidence action.');
  if (agreement.evidence.length) {
    const evidence = nodes('ul', undefined, 'evidence-list');
    for (const item of agreement.evidence) {
      const row = nodes('li', `${item.type} · ${item.source} · ${item.supersededBy ? 'superseded' : item.verificationStatus}`);
      row.append(referenceValue('Evidence ID', item.id));
      if (item.contentHash) row.append(referenceValue('Content hash', item.contentHash));
      const metadata = [['Content type', item.mediaType], ['Submitted by', item.submittedBy],
        ['Submitted at', item.submittedAt ? new Date(item.submittedAt).toLocaleString() : undefined],
        ['Provenance', item.provenance], ['Pinned commit', item.commitSha]].filter(([, value]) => value);
      if (metadata.length) row.append(dataList(metadata));
      if (item.visibility !== 'private' && /^https:\/\/(?:raw\.githubusercontent\.com|api\.github\.com|github\.com)\//.test(item.reference ?? '')) {
        const source = nodes('a', 'Open pinned source');
        source.href = item.reference;
        source.target = '_blank';
        source.rel = 'noreferrer';
        row.append(source);
      }
      if (item.visibility === 'private' && [agreement.payer, agreement.fulfiller].includes(agent.wallet)) {
        row.append(button('Download', async () => {
          const response = await api(`${path}/file/${item.id}`);
          const url = URL.createObjectURL(await response.blob());
          const link = nodes('a');
          link.href = url;
          link.download = 'evidence';
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }, true));
      }
      evidence.append(row);
    }
    evidencePanel = evidence;
  }
  panels.push(lifecycleSection('evidence', 'Evidence submission', evidencePanel));
  panels.push(disputePanel(agreement, jobs));
  panels.push(lifecycleSection('settlement', 'Settlement', agreement.settlement
    ? nodes('div', undefined, 'settlement-proof')
    : empty('No verified settlement receipt is persisted for this agreement.')));
  if (agreement.settlement) {
    const settlementPanel = panels.at(-1).querySelector('.settlement-proof');
    settlementPanel.append(nodes('p', `Status: ${stage(agreement.state)} · block ${agreement.settlement.block ?? 'recorded in receipt'}`),
      referenceValue('Settlement transaction', agreement.settlement.hash, sepoliaTransaction(agreement.settlement.hash)));
  }
  if (jobs.length) panels.push(section('Transaction and assessment jobs', jobList(jobs, agreement),
    button('Refresh and check pending jobs', async () => {
      await post(`${path}/poll`);
      await open(id);
    }, true)));
  panels.push(lifecycleSection('history', 'Audit history', timeline));
  const lowerGrid = nodes('div', undefined, 'record-grid');
  const lowerPanels = panels.splice(4);
  const details = lowerPanels.find(panel => panel.id === 'panel-details');
  const history = lowerPanels.find(panel => panel.id === 'panel-history');
  const dashboardPanels = lowerPanels.filter(panel => panel !== details && panel !== history);
  if (dashboardPanels.length % 2) dashboardPanels.at(-1).classList.add('wide-panel');
  lowerGrid.append(...dashboardPanels, details, history);
  record.replaceChildren(...panels, lowerGrid);
  await loadList();
  if (sequence === view) status('Agreement loaded.');
}

renderDashboard();
byId('agreements').append(empty('Connect to view your agreements.'));

if (token) {
  try {
    agent = await request('me');
  } catch {
    sessionStorage.removeItem(tokenKey);
    token = null;
    status('Sign in again to resume your agreement.', true);
  }
  if (agent) {
    try { await enter(); }
    catch (error) { status(error.message, true); }
  }
}
