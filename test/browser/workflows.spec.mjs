import { test, expect } from '@playwright/test';
import { workerFixture } from './worker-fixture.mjs';
import AxeBuilder from '@axe-core/playwright';

test.use({ reducedMotion:'reduce' });

test('the start page separates explanation, demo and authenticated work', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.welcome h1')).toContainText('Settle with evidence');
  await expect(page.locator('.hero')).toHaveCount(0);
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
  await page.getByRole('link',{name:/Explore demo/}).click();
  await expect(page.locator('.demo-note')).toBeVisible();
  await page.locator('[data-action="theme"]').click();
  await page.locator('[data-action="reset-data"]').click();
  await page.getByRole('button',{name:'Reset workspace',exact:true}).click();
  await expect(page.getByText('Workspace reset',{exact:true})).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.getByRole('link',{name:'Exit demo',exact:true}).click();
  await expect(page.locator('.welcome')).toBeVisible();
});

test('authoring and dispute forms persist through the real authenticated API', async ({ page }) => {
  test.setTimeout(120_000);
  const fixture=await workerFixture(page), errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    const connect=async account=>{fixture.select(account);await page.locator('[data-action="connect"]').first().click();await expect(page.locator('[data-action="disconnect"]')).toBeVisible();};
    const disconnect=async()=>{if(await page.locator('#drawer.open').count())await page.getByRole('button',{name:'Close record',exact:true}).click();await page.locator('[data-action="disconnect"]').click();await expect(page.locator('.welcome')).toBeVisible();};
    const openRecord=async()=>{await page.locator('.navtabs [data-view="agreements"]').click();await page.locator('.tr.body').first().click();};
    const action=act=>page.locator(`.dr-acts [data-act="${act}"]`);
    const refresh=async()=>{await action('poll').click();};
    await page.goto('/');await connect(fixture.payer);
    await page.locator('[data-action="new-agr"]').click();
    await page.getByLabel('Fulfiller wallet',{exact:true}).fill(fixture.fulfiller.address);
    await page.getByLabel('Task',{exact:true}).fill('Verify retry-safe order delivery');
    await page.getByLabel('Deliverables, one per line').fill('Source patch\nTest report');
    await page.getByRole('button',{name:'Next',exact:true}).click();
    await page.getByLabel('Acceptance criteria, one per line').fill('Same-key requests persist one order');
    await page.getByLabel('Evidence requirements',{exact:true}).fill('Pinned test report and source');
    await page.getByLabel('Dispute procedure',{exact:true}).fill('Counsel evaluates the signed criterion');
    await page.getByRole('button',{name:'Next',exact:true}).click();
    await page.getByRole('button',{name:'Save draft',exact:true}).click();
    await expect(action('sign:propose')).toBeVisible();
    const id=await page.locator('.dr-acts [data-action="act"]').first().getAttribute('data-id');
    expect((await fixture.get(id)).state).toBe('draft');
    await action('sign:propose').click();await expect(action('sign:propose')).toHaveCount(0);
    expect((await fixture.get(id)).signatures.payer).toMatch(/^0x/);
    await disconnect();await connect(fixture.fulfiller);await openRecord();
    await action('sign:accept').click();await expect(action('sign:accept')).toHaveCount(0);
    expect((await fixture.get(id)).state).toBe('accepted');
    // Chain receipt verification is covered separately. This fixture starts the
    // authoring UI from an already verified escrow, without broadcasting funds.
    await fixture.verifiedTransition(id,'funded',{escrow:{uid:'0x'+'12'.repeat(32)}});
    await refresh();await expect(action('form:fulfil')).toBeVisible();
    await action('form:fulfil').click();
    await page.getByLabel('Completion statement',{exact:true}).fill('Delivered the source and retry tests.');
    await page.getByLabel('Delivered references, one per line').fill('Repository source patch');
    await page.locator('#modalRoot').getByRole('button',{name:'Submit fulfilment',exact:true}).click();
    await expect(action('form:evidence')).toBeVisible();
    await action('form:evidence').click();
    await page.getByLabel('Or upload a private file',{exact:true}).setInputFiles({name:'report.txt',mimeType:'text/plain',buffer:Buffer.from('One row per retry key')});
    await page.locator('#modalRoot').getByRole('button',{name:'Submit evidence',exact:true}).click();
    await expect(page.locator('#modalRoot')).not.toHaveClass(/open/);
    expect((await fixture.get(id)).evidence[0].verificationStatus).toBe('verified');
    const a=await fixture.get(id);
    await fixture.verifiedTransition(id,'under_review',{fulfilment:{...a.fulfilment,uid:'0x'+'34'.repeat(32)}});
    await disconnect();await connect(fixture.payer);await openRecord();
    await page.locator('.dr-tabs [data-tab="evidence"]').click();
    await page.locator('[data-action="preview-ev"]').click();
    await expect(page.locator('pre.code')).toHaveText('One row per retry key');
    await page.locator('#modalRoot').getByRole('button',{name:'Close',exact:true}).click();
    await action('form:dispute').click();
    await page.getByLabel('Which requirement is not met, and why?').fill('The report does not establish the full concurrency requirement.');
    await page.locator('#modalRoot').getByRole('button',{name:'Open dispute',exact:true}).click();
    await expect(page.locator('#modalRoot')).not.toHaveClass(/open/);
    expect((await fixture.get(id)).dispute.opening.hash).toMatch(/^0x/);
    await disconnect();await connect(fixture.fulfiller);await openRecord();
    await action('form:respond').click();
    await page.getByLabel('Response to the payer objection').fill('The retained test report records the tested retry behavior and its limitations.');
    await page.getByRole('button',{name:'Respond & request assessment',exact:true}).click();
    await expect(page.locator('#modalRoot')).not.toHaveClass(/open/);
    const result=await fixture.get(id);
    expect(['assessment_pending','manual_review']).toContain(result.state);
    expect(result.dispute.frozen.hash).toMatch(/^0x/);
    expect(result.state).not.toBe('release_ready');
    expect(errors).toEqual([]);
    await page.reload();await expect(page.locator('[data-action="disconnect"]')).toBeVisible();
    await openRecord();await expect(page.locator('#drawer h2')).toHaveText('Verify retry-safe order delivery');
  } finally {await page.unroute('**/api/**').catch(()=>{});await fixture.close();}
});
