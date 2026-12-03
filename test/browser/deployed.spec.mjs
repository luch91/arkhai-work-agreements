import { test, expect } from '@playwright/test';
test.use({ reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  await page.route('**/api/console', route => route.fulfill({status: 503, contentType:'application/json', body:'{}'}));
  await page.goto('/');
  await page.waitForTimeout(9000);
});
test('complete replacement renders and navigates every section', async ({ page }) => {
  await expect(page.locator('.hero')).toBeVisible();
  await expect(page.locator('.kpi')).toHaveCount(5);
  await expect(page.locator('#flowCard svg')).toBeVisible();
  for (const name of ['agreements','evidence','settlements','activity']) {
    await page.locator(`.navtabs [data-view="${name}"]`).click();
    await expect(page.locator('main h1')).toHaveText(new RegExp(name,'i'));
  }
});
test('drawer, palette and theme work independently of legacy assets', async ({ page }) => {
  await page.locator('.hero [data-action="drawer-open"]').click();
  await expect(page.locator('#drawer')).toHaveClass(/open/);
  await page.locator('[data-tab="payment"]').click();
  await expect(page.locator('#drBody .txrow').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('[data-action="theme"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.locator('[data-action="pal-open"]').click();
  await expect(page.locator('#palRoot')).toHaveClass(/open/);
  await page.keyboard.press('Escape');
  expect(await page.locator('link[href="/style.css"]').count()).toBe(0);
});

test('light primary buttons retain a readable green background on hover', async ({ page }) => {
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const button = page.locator('[data-action="connect"]');
  await button.hover();
  const style = await button.evaluate(el => ({ image: getComputedStyle(el).backgroundImage, color: getComputedStyle(el).color }));
  expect(style.color).toBe('rgb(255, 255, 255)');
  expect(style.image).toContain('linear-gradient');
  const luminance = rgb => {
    const linear = rgb.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
  };
  const stops = [...style.image.matchAll(/rgb\((\d+), (\d+), (\d+)\)/g)].map(m => m.slice(1).map(Number));
  expect(stops.length).toBe(2);
  for (const stop of stops) expect(1.05 / (luminance(stop) + .05)).toBeGreaterThanOrEqual(4.5);
});

test('the built AppKit picker opens and closes without authenticating a session', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.locator('[data-action="connect"]').click();
  const modal = page.locator('w3m-modal');
  await expect(modal).toBeVisible({ timeout: 30000 });
  await expect(modal.getByText('Connect Wallet', { exact: false }).first()).toBeVisible({ timeout: 15000 });
  await page.keyboard.press('Escape');
  // AppKit keeps an empty custom-element host mounted after closing.
  await expect(modal.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.locator('.addrchip')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('installed wallet authenticates with the Worker and replaces demonstration records', async ({ page }) => {
  // Deterministic boundary fixture: AppKit returns the selected EIP-1193 provider.
  // The session still performs the real challenge/signature/verification protocol.
  await page.route('**/wallet-kit/reown.js', route => route.fulfill({ contentType: 'text/javascript', body: `
    export function createConnector(){return {
      connect:async()=>({provider:window.ethereum,name:'MetaMask'}),
      disconnect:async()=>{},setTheme:()=>{}
    }}
  ` }));
  await page.addInitScript(() => {
    window.ethereum = { isMetaMask: true, request: async ({ method }) => {
      if (method === 'eth_chainId') return '0xaa36a7';
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return ['0x1111111111111111111111111111111111111111'];
      if (method === 'personal_sign') return '0x' + 'ab'.repeat(65);
      throw new Error('Unexpected wallet request: ' + method);
    } };
  });
  const seen = [];
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    seen.push(path);
    const bodies = {
      '/api/auth/challenge': { id: 'challenge', message: 'Worker authentication challenge' },
      '/api/auth/verify': { id: 'agent', wallet: '0x1111111111111111111111111111111111111111', token: 'fixture-session' },
      '/api/agreements': [],
    };
    await route.fulfill({ status: bodies[path] ? 200 : 404, contentType: 'application/json', body: JSON.stringify(bodies[path] || {}) });
  });
  await page.reload();
  await page.locator('[data-action="connect"]').click();
  await expect(page.locator('.addrchip')).toContainText('0x1111');
  await expect(page.locator('.hero')).toHaveCount(0);
  expect(seen).toContain('/api/auth/verify');
  expect(seen).toContain('/api/agreements');
  await page.locator('[data-action="disconnect"]').click();
  await expect(page.locator('[data-action="connect"]')).toBeVisible();
});
