import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const id = '00000000-0000-4000-8000-000000000001';
const pilotId = '6f61265a-56d1-4988-942b-ce976c56cba0';
const payer = '0x1111111111111111111111111111111111111111';
const fulfiller = '0x2222222222222222222222222222222222222222';
const oracle = '0x3333333333333333333333333333333333333333';
const hash = digit => `0x${digit.repeat(64)}`;
const local = process.env.THESMIA_BROWSER_LOCAL === '1';

function fixture(state = 'settled') {
  const accepted = !['draft', 'proposed'].includes(state);
  return {
    id, payer, fulfiller, oracle, state, revision: state === 'settled' ? 25 : 2,
    signatures: accepted ? { payer: hash('1'), fulfiller: hash('2') } : state === 'proposed' ? { payer: hash('1') } : {},
    version: {
      number: 1, hash: hash('a'), canonical: '{"task":"Prevent duplicate orders"}',
      terms: {
        task: 'Prevent duplicate orders during concurrent retries',
        deliverables: ['Pinned order handler', 'Concurrent test report'],
        criteria: ['Same-key concurrent requests create one order', 'Different keys create distinct orders'],
        evidenceRequirements: 'Commit-pinned source and reproducible test output.',
        disputeProcedure: 'Counsel evaluates frozen evidence after Penumbra assessment.',
        deadline: '2099-06-01T00:00:00.000Z', expiry: '2099-06-02T00:00:00.000Z',
      },
    },
    escrow: state === 'settled' ? { uid: hash('b'), hash: hash('c') } : undefined,
    fulfilment: state === 'settled' ? {
      statement: 'Delivered the pinned idempotent handler and concurrent retry evidence.',
      deliverables: ['https://github.com/luch91/arkhai-work-agreements/blob/fixture/orders.mjs'],
      hash: hash('d'), uid: hash('e'),
    } : undefined,
    evidence: state === 'settled' ? [{
      id: 'evidence-1', type: 'test-report', source: 'github', contentHash: hash('f'),
      verificationStatus: 'verified', visibility: 'public', submittedBy: fulfiller,
      submittedAt: '2026-11-25T08:00:00.000Z',
    }] : [],
    dispute: ['settled', 'assessment_pending', 'manual_review'].includes(state) ? {
      objection: 'Concurrent behaviour required independent verification.',
      response: 'The frozen test report covers overlapping requests.',
    } : undefined,
    decision: state === 'settled' ? {
      outcome: 'FULFILLED', reason: 'Every criterion has verified evidence.', txHash: hash('7'),
      findings: [{ criterion: 1, finding: 'Concurrent requests produced one order.', limitation: 'SQLite fixture on Node.js 24.' }],
    } : state === 'manual_review'
      ? { outcome: 'INDETERMINATE', reason: 'Frozen evidence was inaccessible.', findings: [] }
      : undefined,
    settlement: state === 'settled' ? { hash: hash('8'), block: '12208979' } : undefined,
  };
}

const events = [
  ['created', payer], ['propose', payer], ['accept', fulfiller], ['evidence', fulfiller],
  ['dispute', payer], ['respond', fulfiller], ['verified:assessment', oracle], ['verified:payment:collect', oracle],
].map(([action, actor], index) => ({ revision: index + 1, action, actor,
  created_at: `2026-11-25T08:${String(index).padStart(2, '0')}:00.000Z`,
  request_key: `browser-fixture-${index + 1}`, request_hash: hash(String((index % 9) + 1)) }));

async function mockApplication(page, options = {}) {
  options = { state: 'settled', agent: payer, ...options };
  await page.addInitScript(() => sessionStorage.setItem('arkhai.session', 'browser-test-session'));
  await page.addInitScript(() => {
    window.ethereum = { request: async ({ method }) => {
      if (method === 'eth_requestAccounts') return [sessionStorage.getItem('browser-test-wallet')];
      if (method === 'personal_sign') return '0xfixture-signature';
      throw new Error('Fixture wallet does not broadcast transactions.');
    } };
  });
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/', '');
    const method = route.request().method();
    const agreement = fixture(options.state);
    if (options.settlementMode) agreement.version.terms.settlementMode = options.settlementMode;
    if (method === 'POST') {
      if (path === 'agreements' && options.draftError) {
        await options.draftError;
        return route.fulfill({ status: 422, json: { error: 'Escrow expiry must follow the deadline.' } });
      }
      if (path === 'agreements' && options.empty) {
        Object.assign(options, { empty: false, state: 'draft' });
        return route.fulfill({ status: 201, json: fixture('draft') });
      }
      if ([`agreements/${id}/propose`, `agreements/${id}/accept`].includes(path)) {
        expect(route.request().postDataJSON()).toEqual({ signature: '0xfixture-signature' });
        options.state = path.endsWith('/propose') ? 'proposed' : 'accepted';
        return route.fulfill({ json: fixture(options.state) });
      }
      if (path === `agreements/${id}/evidence` && options.receiveEvidence) {
        options.receiveEvidence(route.request().postDataJSON());
        return route.fulfill({ json: {} });
      }
      return route.fulfill({ status: 405, json: { error: 'Fixture mutation disabled.' } });
    }
    if (path === 'me') return route.fulfill({ json: { id: 'agent-fixture', wallet: options.agent } });
    if (path === 'agreements') {
      await options.listReady;
      if (options.listFailure) return route.fulfill({ status: 503, json: { error: 'Verification service unavailable.' } });
      return route.fulfill({ json: options.empty ? [] : [agreement] });
    }
    if (path === `agreements/${id}`) return route.fulfill({ json: { agreement, jobs: options.jobs ?? [], events } });
    if (path === `agreements/${id}/messages`) {
      return route.fulfill({ json: { propose: 'Propose exact fixture version', accept: 'Accept exact fixture version' } });
    }
    return route.fulfill({ status: 404, json: { error: 'Fixture route not found.' } });
  });
  return { set(next) { Object.assign(options, next); } };
}

async function assertWcag22(page) {
  const report = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  await test.info().attach('axe-results', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
  expect(report.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([]);
}

test.beforeEach(async ({ browser }, testInfo) => {
  await testInfo.attach('environment', { body: JSON.stringify({ browserVersion: browser.version(),
    project: testInfo.project.name, viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL }),
  contentType: 'application/json' });
});

test('Pages denies unauthenticated reads of protected resources', async ({ request }) => {
  test.skip(local, 'This test verifies the deployed API only.');
  const paths = ['/api/me', '/api/agreements', `/api/agreements/${pilotId}`];
  const responses = await Promise.all(paths.map(path => request.get(path, { timeout: 20_000 })));
  responses.forEach((response, index) => expect(response.status(), paths[index]).toBe(401));
});

test('anonymous shell has accessible sign-in and hides the workspace', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Thesmia');
  await expect(page.getByRole('button', { name: 'Sign in with wallet' })).toBeVisible();
  await expect(page.locator('#workspace')).toBeHidden();
  await assertWcag22(page);
  await testInfo.attach('sign-in', { body: await page.screenshot(), contentType: 'image/png' });
});

test('settled lifecycle is responsive, navigable and accessible', async ({ page }, testInfo) => {
  await mockApplication(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Prevent duplicate orders/ }).click();
  for (const label of ['Overview', 'Agreement details', 'Agent activity', 'Evidence submission',
    'Dispute centre', 'Settlement', 'Audit history']) await expect(page.getByRole('link', { name: label })).toBeVisible();
  await expect(page.getByText('FULFILLED', { exact: true })).toBeVisible();
  await expect(page.getByText(/Status: settled/)).toBeVisible();
  await expect(page.locator('#panel-activity')).toContainText('persisted actions');
  await expect(page.locator('#panel-evidence')).toContainText('evidence-1');
  await expect(page.locator('#panel-dispute')).toContainText('Concurrent behaviour required');
  await page.getByRole('link', { name: 'Audit history' }).press('Enter');
  await expect(page).toHaveURL(/#panel-history$/);
  await expect(page.locator('#panel-history')).toContainText('browser-fixture-8');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await assertWcag22(page);
  await testInfo.attach(`settled-${testInfo.project.name}`, {
    body: await page.screenshot({ fullPage: true }), contentType: 'image/png',
  });
});

test('creation, proposal and acceptance controls expose labelled forms and exact states', async ({ page }) => {
  const draftError = Promise.withResolvers();
  const application = await mockApplication(page, { empty: true, draftError: draftError.promise });
  await page.goto('/');
  await expect(page.getByText('Select an agreement or start a new draft.')).toBeVisible();
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Draft an agreement' })).toBeVisible();
  await expect(page.getByLabel('Fulfiller wallet')).toBeVisible();
  await expect(page.getByLabel('Acceptance criteria, one per line')).toBeVisible();
  await assertWcag22(page);
  const save = page.getByRole('button', { name: 'Save draft' });
  await save.click();
  await expect(page.getByLabel('Fulfiller wallet')).toBeFocused();
  for (const [label, value] of [
    ['Fulfiller wallet', fulfiller], ['Task', 'Browser fixture task'],
    ['Deliverables, one per line', 'Source'], ['Acceptance criteria, one per line', 'One order'],
    ['Delivery deadline (local time)', '2099-06-02T12:00'], ['Escrow expiry (local time)', '2099-06-01T12:00'],
    ['Evidence requirements', 'Pinned report'], ['Dispute procedure', 'Counsel review'],
  ]) await page.getByLabel(label, { exact: true }).fill(value);
  await save.click();
  try {
    await expect(page.getByRole('status')).toContainText('Saving draft');
    await expect(save).toBeDisabled();
  } finally {
    draftError.resolve();
  }
  await expect(page.getByRole('status')).toContainText('Escrow expiry must follow the deadline.');
  await expect(page.getByRole('status')).toHaveAttribute('data-error', 'true');
  await expect(save).toBeEnabled();

  application.set({ draftError: null });
  await page.getByLabel('Escrow expiry (local time)').fill('2099-06-03T12:00');
  await save.click();
  await page.evaluate(wallet => sessionStorage.setItem('browser-test-wallet', wallet), payer);
  await page.getByRole('button', { name: 'Sign and propose' }).click();
  await expect(page.getByRole('button', { name: 'Revise terms' })).toBeVisible();

  application.set({ agent: fulfiller });
  await page.reload();
  await page.getByRole('button', { name: /Prevent duplicate orders/ }).click();
  await expect(page.getByRole('button', { name: 'Decline proposal' })).toBeVisible();
  await page.evaluate(wallet => sessionStorage.setItem('browser-test-wallet', wallet), fulfiller);
  await page.getByRole('button', { name: 'Sign and accept' }).click();
  await expect(page.getByRole('heading', { name: 'Accepted agreement details' })).toBeVisible();
});

test('keyboard focus, wallet error and protected-route recovery are visible', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveAttribute('id', 'connect');
  const focus = await page.locator('#connect').evaluate(element => {
    const style = getComputedStyle(element);
    return { width: style.outlineWidth, style: style.outlineStyle };
  });
  expect(focus).toEqual({ width: '3px', style: 'solid' });
  if (local) await expect(page.locator('#connect')).toHaveCSS('outline-color', 'rgb(244, 193, 110)');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText('Open the workspace in a browser with an Ethereum wallet.');
  if (local) await expect(page.locator('#connect')).toBeFocused();

  const listReady = Promise.withResolvers();
  await mockApplication(page, { listReady: listReady.promise, listFailure: true });
  await page.reload({ waitUntil: 'commit' });
  const status = page.getByRole('status');
  try {
    await expect(status).toHaveText('Loading agreements…');
    await expect(status).toHaveAttribute('aria-live', 'polite');
    await testInfo.attach('loading status tree', { body: await status.ariaSnapshot(), contentType: 'text/plain' });
  } finally {
    listReady.resolve();
  }
  await expect(status).toHaveText('Verification service unavailable.');
  await expect(status).toHaveAttribute('data-error', 'true');
  await expect(status).toHaveAttribute('aria-live', 'polite');
  await testInfo.attach('failure status tree', { body: await status.ariaSnapshot(), contentType: 'text/plain' });
  await page.keyboard.press('Tab');
  await expect(page.locator('#connect')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'New', exact: true })).toBeFocused();
});

test('evidence form submits a fixture and pending/manual-review states show no verified settlement', async ({ page }) => {
  const submitted = Promise.withResolvers();
  const application = await mockApplication(page, { state: 'under_review', receiveEvidence: submitted.resolve });
  await page.goto('/');
  const agreement = page.getByRole('button', { name: /Prevent duplicate orders/ });
  await agreement.click();
  await expect(page.getByRole('button', { name: 'Open dispute' })).toBeVisible();
  await page.getByRole('button', { name: 'Add evidence' }).click();
  await page.getByLabel('Evidence type').selectOption('test-report');
  await page.getByLabel('Private file, up to 256 KiB').setInputFiles({
    name: 'fixture.txt', mimeType: 'text/plain', buffer: Buffer.from('browser fixture'),
  });
  await assertWcag22(page);
  await page.getByRole('button', { name: 'Save evidence' }).click();
  expect(await submitted.promise).toMatchObject({ type: 'test-report', filename: 'fixture.txt' });
  await expect(page.getByRole('status')).toHaveText('Agreement loaded.');

  application.set({ state: 'assessment_pending', jobs: [{ kind: 'assessment', status: 'retry',
    last_error: 'Awaiting finality', tx_hash: hash('6') }] });
  await agreement.click();
  await expect(page.getByText('assessment: retry')).toBeVisible();
  await expect(page.getByText('Awaiting finality')).toBeVisible();
  await expect(page.locator('#panel-settlement')).toContainText('No verified settlement receipt');

  application.set({ state: 'arbitrated', jobs: [{ kind: 'payment:collect', status: 'pending', tx_hash: hash('8') }] });
  await agreement.click();
  await expect(page.getByText('collect: pending')).toBeVisible();
  await expect(page.locator('#panel-settlement')).toContainText('No verified settlement receipt');

  application.set({ state: 'manual_review', jobs: [] });
  await agreement.click();
  await expect(page.getByText('INDETERMINATE', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /collect|authorise.*release/i })).toHaveCount(0);
});

test('rejection refund controls follow the signed mode, role and verified state', async ({ page }) => {
  test.skip(!local, 'The rejection refund candidate is verified against the checkout.');
  const app = await mockApplication(page, { state: 'refund_ready' });
  const agreement = page.getByRole('button', { name: /Prevent duplicate orders/ });
  const open = async () => {
    await agreement.click();
    await expect(page.getByRole('status')).toHaveText('Agreement loaded.');
  };
  const claim = page.getByRole('button', { name: 'Record payer refund claim' });
  const authorise = page.getByRole('button', { name: 'Authorise refund after rejection' });
  const refund = page.getByRole('button', { name: 'Return 1 test USDC to payer' });
  await page.goto('/');
  await open();
  await expect(claim).toHaveCount(0);
  app.set({ settlementMode: 'rejection-refund' });
  await open();
  await expect(claim).toBeVisible();
  await expect(refund).toHaveCount(0);
  app.set({ state: 'refund_authorised' });
  await open();
  await expect(refund).toBeVisible();
  app.set({ state: 'manual_review' });
  await open();
  await expect(page.getByText('INDETERMINATE', { exact: true })).toBeVisible();
  await expect(claim.or(authorise).or(refund)).toHaveCount(0);
  app.set({ state: 'refund_claimed', agent: oracle });
  await page.reload();
  await open();
  await expect(authorise).toBeVisible();
  await expect(refund).toHaveCount(0);
});
