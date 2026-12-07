import { defineConfig } from '@playwright/test';

// Browser tests run against the BUILT package in dist/advanced_text_editor
// (run `npm run package` first; `npm test` does both).
export default defineConfig({
  testDir: './test',
  testMatch: '*.spec.mjs',
  globalSetup: './test/global-setup.mjs',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    // Uses the installed Google Chrome (preinstalled on GitHub's ubuntu runners).
    channel: 'chrome',
    headless: true,
  },
});
