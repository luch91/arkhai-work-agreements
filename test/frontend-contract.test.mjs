import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { test } from 'node:test';
const html = readFileSync(new URL('../app/public/index.html', import.meta.url), 'utf8');
test('replacement console is the sole workspace document', () => {
  assert.match(html, /id="thesmia-css"/);
  for (const file of ['style.css', 'console.css', 'workspace.mjs']) {
    assert.equal(existsSync(new URL(`../app/public/${file}`, import.meta.url)), false);
    assert.equal(html.includes(`/${file}`), false);
  }
});
test('replacement retains the complete console surfaces', () => {
  for (const name of ['renderWelcome', 'renderDashboard', 'renderAgreements', 'renderEvidence', 'renderSettlements', 'renderActivity', 'renderDrawer', 'renderPal', 'flowChartSVG', 'donutSVG']) assert.ok(html.includes(`function ${name}(`));
  assert.match(html, /createWorkflows/);
});
