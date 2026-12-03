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
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.locator('[data-action="pal-open"]').click();
  await expect(page.locator('#palRoot')).toHaveClass(/open/);
  await page.keyboard.press('Escape');
  expect(await page.locator('link[href="/style.css"]').count()).toBe(0);
});
