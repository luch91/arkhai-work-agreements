import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { privateKeyToAccount } from 'viem/accounts';

const [id] = process.argv.slice(2);
assert(/^[a-f0-9-]{36}$/.test(id ?? ''));
const key = process.env.ARKHAI_AGENT_KEY;
delete process.env.ARKHAI_AGENT_KEY;
assert(/^0x[a-f0-9]{64}$/i.test(key ?? ''), 'Protected payer credential is unavailable.');
const account = privateKeyToAccount(key);
const browser = await chromium.launch({ headless: true });
const errors = [];
let signatures = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', error => errors.push(error.message));
  await page.exposeFunction('testWalletRequest', async ({ method, params }) => {
    if (method === 'eth_requestAccounts') return [account.address];
    if (method === 'eth_chainId') return '0xaa36a7';
    if (method === 'personal_sign') {
      assert.equal(params[1].toLowerCase(), account.address.toLowerCase());
      const message = Buffer.from(params[0].slice(2), 'hex').toString('utf8');
      assert(message.startsWith('Arkhai Work Agreements'));
      assert(message.includes('Origin: https://arkhai-work-agreements.uhlor-metreome.workers.dev'));
      assert(message.includes('Nonce:'), 'Only a sign-in challenge may be signed in this UI check.');
      signatures++;
      return account.signMessage({ message: { raw: params[0] } });
    }
    throw new Error(`UI verification does not permit ${method}.`);
  });
  await page.addInitScript(() => {
    window.ethereum = { request: request => window.testWalletRequest(request) };
  });
  await page.goto('http://127.0.0.1:4173');
  await page.locator('#connect').click();
  await page.getByRole('button', { name: /Browser wallet/ }).click();
  await page.getByRole('button', { name: /Thesmia settlement console live check: settlement-design-20261128/ }).click();
  await page.waitForFunction(id => document.querySelector('.identifier')?.textContent.includes(id), id);
  await page.waitForFunction(() => document.querySelector('#status-message')?.textContent === 'Agreement loaded.');
  assert.equal(signatures, 1);
  assert.equal(await page.locator('.review-grid').count(), 1);
  assert.equal(await page.locator('.verification-list').count(), 1);
  assert.equal(await page.locator('.payment-amount').textContent(), '1 test USDC');
  await mkdir('artifacts/live-design', { recursive: true });
  await page.screenshot({ path: 'artifacts/live-design/desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  await page.screenshot({ path: 'artifacts/live-design/mobile.png' });
  assert.deepEqual(errors, []);
  const report = { id, wallet: account.address, signInSignatures: signatures,
    liveApi: 'http://127.0.0.1:4173/api', apiRouting: 'Same-origin preview proxy to the hosted Worker',
    localFrontend: 'http://127.0.0.1:4173', state: await page.locator('.stage').textContent(),
    runtimeErrors: errors, mobileOverflow: false, transactionSigning: 'Handled separately by the journaled operator flow' };
  await writeFile('artifacts/live-design/ui-verification.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
