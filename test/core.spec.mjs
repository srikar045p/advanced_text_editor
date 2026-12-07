import { test, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const page_ = path.join(path.dirname(fileURLToPath(import.meta.url)), '.build', 'core.html');

test.beforeEach(async ({ page }) => {
  await page.goto('file://' + page_);
  await page.waitForFunction(() => window.ready);
});

const html = (page) => page.evaluate(() => document.getElementById('ed').innerHTML);
const make = (page, value) => page.evaluate((v) => window.makeEditor(v), value);
const caret = (page, sel, off = 0) => page.evaluate(([s, o]) => window.caretIn(s, o), [sel, off]);
const exec = (page, cmd, val) => page.evaluate(([c, v]) => window.editor.execCmd(c, v), [cmd, val]);

test.describe('sanitization', () => {
  test('strips scripts and event handlers from the initial value', async ({ page }) => {
    await make(page, '<p onclick="x()">Hi</p><script>alert(1)</script><img src="x" onerror="alert(1)">');
    const out = await html(page);
    expect(out).not.toMatch(/script|onclick|onerror/);
    expect(out).toContain('Hi');
  });

  test('getHTML never returns a javascript: link', async ({ page }) => {
    await make(page, '<p>link here</p>');
    await page.evaluate(() => {
      const t = document.querySelector('#ed p').firstChild;
      document.getElementById('ed').focus();
      const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 4);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      window.editor.insertLink('javascript:alert(1)');
    });
    expect(await page.evaluate(() => window.editor.getHTML())).not.toContain('javascript:');
  });
});

test.describe('ordered list styles (real browser execCommand)', () => {
  test('plain paragraph becomes an <ol> with the chosen type', async ({ page }) => {
    await make(page, '<p>one</p>');
    await caret(page, '#ed p');
    await exec(page, 'insertOrderedList', 'a');
    await expect.poll(() => html(page)).toMatch(/<ol type="a"><li>one<\/li><\/ol>/);
  });

  test('restyling an existing list keeps the list (does not toggle it off)', async ({ page }) => {
    await make(page, '<ol><li>one</li><li>two</li></ol>');
    await caret(page, '#ed li:nth-child(2)');
    await exec(page, 'insertOrderedList', 'I');
    const out = await html(page);
    expect(out).toContain('<ol type="I">');
    expect(out).toContain('<li>one</li><li>two</li>');
  });

  test('restyling twice in a row keeps the list', async ({ page }) => {
    await make(page, '<ol><li>one</li></ol>');
    await caret(page, '#ed li');
    await exec(page, 'insertOrderedList', 'a');
    await exec(page, 'insertOrderedList', 'i');
    expect(await html(page)).toBe('<ol type="i"><li>one</li></ol>');
  });

  test('nested list: only the innermost list around the caret is restyled', async ({ page }) => {
    await make(page, '<ol><li>outer<ol><li>inner</li></ol></li></ol>');
    await caret(page, '#ed ol ol li');
    await exec(page, 'insertOrderedList', 'a');
    const types = await page.evaluate(() =>
      [...document.querySelectorAll('#ed ol')].map((o) => o.getAttribute('type')));
    expect(types).toEqual([null, 'a']);
    expect(await page.evaluate(() => document.querySelector('#ed ol ol li').textContent)).toBe('inner');
  });

  test('caret in a paragraph outside an existing list does not restyle that list', async ({ page }) => {
    await make(page, '<ol type="I"><li>existing</li></ol><p>middle</p><p>outside</p>');
    await caret(page, '#ed p:last-of-type');
    await exec(page, 'insertOrderedList', 'a');
    const lists = await page.evaluate(() =>
      [...document.querySelectorAll('#ed ol')].map((o) => [o.getAttribute('type'), o.textContent]));
    expect(lists).toEqual([['I', 'existing'], ['a', 'outside']]);
  });

  test('caret inside a bullet list converts it to an ordered list of that type', async ({ page }) => {
    await make(page, '<ul><li>bullet</li></ul>');
    await caret(page, '#ed li');
    await exec(page, 'insertOrderedList', 'A');
    // Chrome may wrap the moved text in <span style="font-size:…"> (an execCommand quirk),
    // so assert on structure rather than exact markup.
    const shape = await page.evaluate(() => ({
      ul: document.querySelectorAll('#ed ul').length,
      types: [...document.querySelectorAll('#ed ol')].map((o) => o.getAttribute('type')),
      text: document.querySelector('#ed ol li')?.textContent,
    }));
    expect(shape).toEqual({ ul: 0, types: ['A'], text: 'bullet' });
  });

  test('a list outside the editor is never touched', async ({ page }) => {
    await make(page, '<p>inside</p>');
    await page.evaluate(() => document.body.insertAdjacentHTML('afterbegin', '<ol id="outside"><li>x</li></ol>'));
    await caret(page, '#ed p');
    await exec(page, 'insertOrderedList', 'i');
    expect(await page.evaluate(() => document.getElementById('outside').getAttribute('type'))).toBeNull();
  });
});

test.describe('lifecycle', () => {
  test('execCmd emits sanitized HTML through onChange', async ({ page }) => {
    await make(page, '<p>bold me</p>');
    await page.evaluate(() => {
      const t = document.querySelector('#ed p').firstChild;
      document.getElementById('ed').focus();
      const r = document.createRange(); r.selectNodeContents(t);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
    await exec(page, 'bold');
    const changes = await page.evaluate(() => window.changes);
    expect(changes.at(-1)).toBe('<p><b>bold me</b></p>');
  });

  test('setEditable toggles contentEditable', async ({ page }) => {
    await make(page, '<p>x</p>');
    expect(await page.evaluate(() => (window.editor.setEditable(false), document.getElementById('ed').isContentEditable))).toBe(false);
    expect(await page.evaluate(() => (window.editor.setEditable(true), document.getElementById('ed').isContentEditable))).toBe(true);
  });

  test('destroy stops change events and editing', async ({ page }) => {
    await make(page, '<p>x</p>');
    await page.evaluate(() => window.editor.destroy());
    await page.locator('#ed').click({ force: true });
    await page.keyboard.type('abc');
    expect(await page.evaluate(() => window.changes.length)).toBe(0);
    expect(await html(page)).toBe('<p>x</p>');
  });

  test('word count', async ({ page }) => {
    await make(page, '<p>two words</p><p>three</p>');
    expect(await page.evaluate(() => window.editor.getWordCount().words)).toBe(3);
  });
});
