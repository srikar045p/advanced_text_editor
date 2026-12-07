import { test, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const page_ = path.join(path.dirname(fileURLToPath(import.meta.url)), '.build', 'react.html');

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e));
  page.errors = errors;
  await page.goto('file://' + page_);
  await page.waitForFunction(() => window.ready);
  await page.locator('.editor-content').waitFor();
});

test.afterEach(async ({ page }) => {
  expect(page.errors).toEqual([]);
});

test('controlled usage: typing keeps the caret in place (1.1.0 regression)', async ({ page }) => {
  const area = page.locator('.editor-content');
  await area.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' world, typed one key at a time');
  // If the DOM were rewritten on each keystroke, the caret would jump and the text would scramble.
  await expect(area).toHaveText('Hello world, typed one key at a time');
  await expect(page.locator('#value')).toHaveText('<p>Hello world, typed one key at a time</p>');
});

test('typing across multiple paragraphs stays in order', async ({ page }) => {
  const area = page.locator('.editor-content');
  await area.click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second line');
  await expect(area.locator('p')).toHaveText(['Hello!', 'Second line']);
});

test('an external initialValue change replaces content and is sanitized', async ({ page }) => {
  await page.evaluate(() => window.setContent('<p>Record B</p><img src="x" onerror="alert(1)">'));
  const area = page.locator('.editor-content');
  await expect(area.locator('p')).toHaveText('Record B');
  expect(await area.innerHTML()).not.toContain('onerror');
});

test('toolbar Bold applies to the selection and reports the change', async ({ page }) => {
  const area = page.locator('.editor-content');
  await area.click();
  await page.keyboard.press('Control+A');
  await page.locator('button[title^="Bold"]').click();
  await expect(page.locator('#value')).toHaveText('<p><b>Hello</b></p>');
  await expect(page.locator('button[title^="Bold"]')).toHaveClass(/active/);
});

test('list style picker restyles the current list and can pick the same style again', async ({ page }) => {
  const area = page.locator('.editor-content');
  const picker = page.locator('select[title="List Style"]');
  await area.click();
  await picker.selectOption('a');
  await expect(area.locator('ol')).toHaveAttribute('type', 'a');
  await area.click();
  await picker.selectOption('I');
  await area.click();
  await picker.selectOption('I');
  await expect(area.locator('ol')).toHaveCount(1);
  await expect(area.locator('ol')).toHaveAttribute('type', 'I');
});

test('word count updates while typing', async ({ page }) => {
  await page.locator('.editor-content').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' there friend');
  await expect(page.locator('.ae-status-bar')).toContainText('Words: 3');
});
