import { defineConfig, devices } from '@playwright/test';

// Browser tests run against the BUILT package in dist/advanced_text_editor
// (run `npm run package` first; `npm test` does both).
//
// Default: installed Google Chrome. Set ALL_BROWSERS=1 to also run Firefox and WebKit (Safari's
// engine); those need `npx playwright install --with-deps firefox webkit` first.
const projects = [{ name: 'chrome', use: { channel: 'chrome' } }];
if (process.env.ALL_BROWSERS) {
  projects.push(
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  );
}

export default defineConfig({
  testDir: './test',
  testMatch: '*.spec.mjs',
  globalSetup: './test/global-setup.mjs',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'list',
  use: { headless: true },
  projects,
});
