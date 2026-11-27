import { defineConfig, devices } from '@playwright/test';

const viewports = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
  mobile: { width: 390, height: 844 },
};

const browsers = [
  ['chromium', devices['Desktop Chrome']],
  ['firefox', devices['Desktop Firefox']],
  ['webkit', devices['Desktop Safari']],
];

const local = process.env.THESMIA_BROWSER_LOCAL === '1';
const localURL = `http://127.0.0.1:${process.env.THESMIA_BROWSER_PORT ?? 4173}`;
const artifactDir = process.env.THESMIA_BROWSER_ARTIFACTS ?? (local ? 'artifacts/browser-local' : 'artifacts/browser-hosted');

export default defineConfig({
  testDir: './test/browser',
  timeout: 45_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['line'], ['html', { outputFolder: `${artifactDir}/report`, open: 'never' }],
    ['json', { outputFile: `${artifactDir}/results.json` }]],
  outputDir: `${artifactDir}/results`,
  ...(local && { webServer: { command: 'node test/browser/static-server.mjs', url: localURL } }),
  use: {
    baseURL: local ? localURL : process.env.THESMIA_URL || 'https://thesmia.pages.dev',
    serviceWorkers: 'block',
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: browsers.flatMap(([browserName, device]) => Object.entries(viewports).map(([viewportName, viewport]) => ({
    name: `${browserName}-${viewportName}`,
    use: { ...device, browserName, viewport },
  }))),
});
