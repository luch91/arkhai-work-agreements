const byId = id => document.getElementById(id);
const record = byId('record');
const tokenKey = 'arkhai.session';
let token = sessionStorage.getItem(tokenKey);
let agent;
let current;
let delegate;
let busy = false;
let view = 0;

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
    throw new Error(failure.error || 'The request did not complete.');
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
  catch (error) { status(error.message, true); }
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
  delegate = window.ethereum;
  if (!delegate) throw new Error('Open the workspace in a browser with an Ethereum wallet.');
  return delegate.request({ method: 'eth_requestAccounts' });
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

byId('connect').onclick = () => task(byId('connect'), 'Waiting for your wallet…', async () => {
  const [owner] = await walletAccounts();
  const { id, message } = await post('auth/challenge', { wallet: owner });
  const signed = await post('auth/verify', { id, signature: await sign(message, owner) });
  token = signed.token;
  sessionStorage.setItem(tokenKey, token);
  agent = { id: signed.id, wallet: signed.wallet };
  await enter();
});

async function enter() {
  byId('connect').textContent = `${agent.wallet.slice(0, 7)}…${agent.wallet.slice(-5)}`;
  byId('intro').hidden = true;
  byId('workspace').hidden = false;
  status('Loading agreements…');
  await loadList();
  if (!current) record.replaceChildren(nodes('h2', 'Agreement workspace'), nodes('p', 'Select an agreement or start a new draft.', 'muted'));
  status('Signed in.');
}

async function loadList() {
  const list = await request('agreements');
  byId('agreements').replaceChildren(...list.map(item => {
    const label = item.version.terms.task.length > 72 ? `${item.version.terms.task.slice(0, 69)}…` : item.version.terms.task;
    const control = button(label, () => open(item.id), true);
    control.append(nodes('small', stage(item.state)));
    control.setAttribute('aria-current', String(item.id === current));
    return control;
  }));
}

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
    submit.textContent = 'Save revised draft';
  }
  form.onsubmit = event => {
    event.preventDefault();
    void task(submit, 'Saving draft…', async () => {
      const values = Object.fromEntries(new FormData(form));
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
  if (!busy) editor();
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
  if (await delegate.request({ method: 'eth_chainId' }) !== '0xaa36a7') {
    await delegate.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0xaa36a7' }] });
  }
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
  heading.append(nodes('p', stage(agreement.state), 'stage'), nodes('h2', terms.task), identifier);
  const timeline = nodes('ol', undefined, 'timeline');
  for (const event of events.slice().reverse()) {
    const line = nodes('li');
    line.append(nodes('strong', `Revision ${event.revision} · ${stage(event.action)}`),
      nodes('div', `${new Date(event.created_at).toLocaleString()} · ${event.actor}`, 'muted'),
      nodes('code', event.request_key), nodes('code', event.request_hash));
    timeline.append(line);
  }
  const panels = [heading, lifecycleNavigation(), lifecycleSection('overview', 'Overview', dataList([
    ['Persisted state', stage(agreement.state)], ['Revision', String(agreement.revision)],
    ['Payer agent', agreement.payer], ['Fulfiller agent', agreement.fulfiller], ['Oracle agent', agreement.oracle],
  ])), lifecycleSection('details', agreement.signatures?.fulfiller ? 'Accepted agreement details' : 'Agreement details', dataList([
    ['Version', String(agreement.version.number)], ['Terms hash', agreement.version.hash], ['Payer', agreement.payer],
    ['Fulfiller', agreement.fulfiller], ['Delivery', new Date(terms.deadline).toLocaleString()], ['Expiry', new Date(terms.expiry).toLocaleString()],
    ['Payment', '1 test USDC on Sepolia'], ['Evidence required', terms.evidenceRequirements], ['Dispute procedure', terms.disputeProcedure],
  ]), nodes('h3', 'Deliverables'), bullets(terms.deliverables), nodes('h3', 'Acceptance criteria'), bullets(terms.criteria))];
  const actions = actionLinks(agreement, jobs);
  if (actions.childElementCount) panels.push(section('Available actions', actions));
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
    const evidence = nodes('ul');
    for (const item of agreement.evidence) {
      const row = nodes('li', `${item.type} · ${item.source} · ${item.supersededBy ? 'superseded' : item.verificationStatus}`);
      row.append(referenceValue('Evidence ID', item.id));
      if (item.contentHash) row.append(referenceValue('Content hash', item.contentHash));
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
  panels.push(lifecycleSection('dispute', 'Dispute centre', agreement.dispute ? nodes('p', agreement.dispute.objection)
    : empty('No dispute has been opened.'), agreement.dispute
    ? nodes('p', agreement.dispute.response ?? 'Awaiting the fulfiller response.', 'muted') : empty('')));
  if (agreement.decision) panels.push(section('Decision', nodes('p', agreement.decision.outcome), nodes('p', agreement.decision.reason),
    bullets(agreement.decision.findings.map(item => `Criterion ${item.criterion}: ${item.finding} ${item.limitation}`)),
    ...(agreement.decision.txHash ? [referenceValue('Counsel transaction', agreement.decision.txHash,
      studioTransaction(agreement.decision.txHash))] : [])));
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
  record.replaceChildren(...panels);
  await loadList();
  if (sequence === view) status('Agreement loaded.');
}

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
