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
  await page.locator('button[data-ae-title^="Bold"]').click();
  await expect(page.locator('#value')).toHaveText('<p><b>Hello</b></p>');
  await expect(page.locator('button[data-ae-title^="Bold"]')).toHaveClass(/active/);
});

test('list style picker restyles the current list and can pick the same style again', async ({ page }) => {
  const area = page.locator('.editor-content');
  const pick = async (name) => {
    await page.getByRole('button', { name: 'Numbered list styles' }).click();
    await page.getByRole('menuitemradio', { name, exact: true }).click();
  };
  await area.click();
  await pick('a, b, c');
  await expect(area.locator('ol')).toHaveAttribute('type', 'a');
  await area.click();
  await pick('I, II, III');
  await area.click();
  await pick('I, II, III');
  await expect(area.locator('ol')).toHaveCount(1);
  await expect(area.locator('ol')).toHaveAttribute('type', 'I');
});

test('word count updates while typing', async ({ page }) => {
  await page.locator('.editor-content').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' there friend');
  await expect(page.locator('.ae-status-bar')).toContainText('Words: 3');
});

test.describe('1.1.2 regressions', () => {
  const selectText = (page, from, to) => page.evaluate(([a, b]) => {
    const t = document.querySelector('.editor-content p').firstChild;
    const r = document.createRange(); r.setStart(t, a); r.setEnd(t, b);
    document.querySelector('.editor-content').focus(); getSelection().removeAllRanges(); getSelection().addRange(r);
  }, [from, to]);
  const load = async (page, html) => {
    await page.evaluate((h) => window.setContent(h), html);
    await expect(page.locator('.editor-content')).toHaveText(html.replace(/<[^>]+>/g, ''));
  };

  test('toolbar works from the keyboard (Enter and Space)', async ({ page }) => {
    await page.locator('.editor-content').click();
    await page.keyboard.press('Control+A');
    await page.locator('button[data-ae-title^="Bold"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#value')).toHaveText('<p><b>Hello</b></p>');
    // After an action focus returns to the editor (so typing continues there); re-focus the button.
    await page.locator('button[data-ae-title^="Bold"]').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('#value')).toHaveText('<p>Hello</p>');
  });

  test('toggle buttons expose their state to assistive tech', async ({ page }) => {
    await page.locator('.editor-content').click();
    await page.keyboard.press('Control+A');
    await page.locator('button[data-ae-title^="Bold"]').click();
    await expect(page.locator('button[data-ae-title^="Bold"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('toolbar', { name: 'Formatting' })).toBeVisible();
  });

  test('inside a <form>: toolbar clicks and Enter in the link dialog never submit it', async ({ page }) => {
    await page.evaluate(() => {
      const form = document.createElement('form'); window.submits = 0;
      form.addEventListener('submit', (e) => { e.preventDefault(); window.submits++; });
      const wrap = document.querySelector('.editor-wrapper'); wrap.parentNode.insertBefore(form, wrap); form.appendChild(wrap);
    });
    await page.locator('.editor-content').click();
    await page.keyboard.press('Control+A');
    for (const title of ['Bold (Ctrl+B)', 'Italic (Ctrl+I)', 'Undo (Ctrl+Z)', 'Align Center', 'Bullet List']) {
      await page.locator(`button[data-ae-title="${title}"]`).click();
    }
    await page.locator('button[data-ae-title="Insert Link"]').click();
    await page.locator('.ae-link-dialog input').first().fill('https://example.com');
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => window.submits)).toBe(0);
    expect(await page.evaluate(() => [...document.querySelectorAll('.editor-wrapper button')].every((b) => b.type === 'button'))).toBe(true);
  });

  test('link dialog wraps the selected text (selection survives the dialog)', async ({ page }) => {
    await load(page, '<p>one two three</p>');
    await selectText(page, 4, 7);
    await page.locator('button[data-ae-title="Insert Link"]').click();
    await page.locator('.ae-link-dialog input').first().fill('https://example.com');
    await page.locator('.ae-dialog-btn-primary').click();
    await expect(page.locator('#value')).toHaveText(
      '<p>one <a href="https://example.com/" target="_blank" rel="noopener noreferrer">two</a> three</p>');
  });

  test('link with display text is inserted at the caret, not at the start', async ({ page }) => {
    await load(page, '<p>alpha beta</p>');
    await selectText(page, 5, 5);
    await page.locator('button[data-ae-title="Insert Link"]').click();
    await page.locator('.ae-link-dialog input').first().fill('example.com');
    await page.locator('.ae-link-dialog input').nth(1).fill('LINK');
    await page.locator('.ae-dialog-btn-primary').click();
    await expect(page.locator('#value')).toHaveText(
      '<p>alpha<a href="https://example.com/" target="_blank" rel="noopener noreferrer">LINK</a> beta</p>');
  });

  test('unsafe link is refused with a message and nothing is inserted', async ({ page }) => {
    await load(page, '<p>one two</p>');
    await selectText(page, 0, 3);
    await page.locator('button[data-ae-title="Insert Link"]').click();
    await page.locator('.ae-link-dialog input').first().fill('javascript:alert(1)');
    await page.locator('.ae-dialog-btn-primary').click();
    await expect(page.getByRole('alert')).toContainText('web address');
    await expect(page.locator('.ae-link-dialog')).toBeVisible();
    expect(await page.locator('.editor-content a').count()).toBe(0);
  });

  test('typing then deleting everything reports "" (so "required" validation works)', async ({ page }) => {
    const area = page.locator('.editor-content');
    await area.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' more');
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Delete');
    await expect(page.locator('#value')).toHaveText('');
    // Placeholder is shown: .ae-empty is set and ::before has content. (Firefox reports the
    // unresolved "attr(data-placeholder)" from getComputedStyle, Chrome the resolved text.)
    await expect(area).toHaveClass(/ae-empty/);
    expect(['"Start typing..."', 'attr(data-placeholder)']).toContain(
      await area.evaluate((el) => getComputedStyle(el, '::before').content));
  });

  test('Tab does not trap keyboard focus in the editor', async ({ page }) => {
    // Something focusable after the editor, so every browser has a target for Tab
    // (with nothing after it, Firefox may keep focus where it is).
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<button id="after-editor">after</button>'));
    await page.locator('.editor-content').click();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement.classList.contains('editor-content'))).toBe(false);
    await expect(page.locator('#value')).toHaveText('<p>Hello</p>');
  });
});

test.describe('1.1.3 link dialog accessibility', () => {
  test('modal: focus moves in, Tab is trapped, Cancel returns focus to the link button', async ({ page }) => {
    await page.locator('.editor-content').click();
    const linkBtn = page.locator('button[data-ae-title="Insert Link"]');
    await linkBtn.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Insert link' });
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog.getByLabel('Link address')).toBeFocused();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
    await dialog.getByRole('button', { name: 'Cancel' }).focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(linkBtn).toBeFocused();
  });

  test('opened with the mouse and cancelled with Escape: focus returns to the text', async ({ page }) => {
    await page.locator('.editor-content').click();
    await page.locator('button[data-ae-title="Insert Link"]').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.editor-content')).toBeFocused();
  });
});

test.describe('1.2.1 toolbar reflects the text', () => {
  test('undo / redo are disabled until there is something to undo / redo', async ({ page }) => {
    const undo = page.locator('button[data-ae-title^="Undo"]');
    const redo = page.locator('button[data-ae-title^="Redo"]');
    await expect(undo).toBeDisabled();
    await expect(redo).toBeDisabled();
    await page.locator('.editor-content').click();
    await page.keyboard.press('End');
    await page.keyboard.type('!');
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect(redo).toBeEnabled();
  });

  test('font, size and list style dropdowns follow the caret', async ({ page }) => {
    await page.evaluate(() => window.setContent('<p><font face="Georgia" size="5">styled</font></p><ol type="i"><li>roman</li></ol><p>plain</p>'));
    await expect(page.locator('.editor-content ol')).toHaveCount(1);
    const font = page.locator('select[data-ae-title="Font Family"]');
    const size = page.locator('input[aria-label="Font size"]');
    const numbers = page.getByRole('button', { name: 'Numbered list styles' });
    const checkedStyle = async () => {
      await numbers.click();
      const checked = page.getByRole('menuitemradio', { checked: true });
      const names = await checked.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
      await numbers.click(); // closes again
      return names;
    };
    await page.locator('.editor-content font').click();
    await expect(font).toHaveValue('georgia');
    await expect(size).toHaveValue('24'); // <font size="5"> shown in px
    await page.locator('.editor-content li').click();
    expect(await checkedStyle()).toEqual(['i, ii, iii']);
    await page.locator('.editor-content p').last().click();
    const plain = await page.evaluate(() => String(parseFloat(getComputedStyle(document.querySelector('.editor-content p:last-of-type')).fontSize)));
    await expect(size).toHaveValue(plain);
    await expect(font).toHaveValue('');   // "Font": the default font isn't in the list
    expect(await checkedStyle()).toEqual([]);
  });

  test('link dialog starts with the selected text', async ({ page }) => {
    await page.evaluate(() => window.setContent('<p>one two three</p>'));
    await expect(page.locator('.editor-content')).toHaveText('one two three');
    await page.evaluate(() => {
      const t = document.querySelector('.editor-content p').firstChild;
      const r = document.createRange(); r.setStart(t, 4); r.setEnd(t, 7);
      document.querySelector('.editor-content').focus(); getSelection().removeAllRanges(); getSelection().addRange(r);
    });
    await page.locator('button[data-ae-title="Insert Link"]').click();
    await expect(page.getByLabel('Link text')).toHaveValue('two');
  });
});

test.describe('1.3.0 font size field (#8)', () => {
  const field = (page) => page.locator('input[aria-label="Font size"]');
  const selectWord = (page) => page.evaluate(() => {
    const t = document.querySelector('.editor-content p').firstChild;
    const ed = document.querySelector('.editor-content'); ed.focus();
    const r = document.createRange(); r.setStart(t, 4); r.setEnd(t, 9);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });

  test('typing a size and Enter applies it to the selection, then the text has focus again', async ({ page }) => {
    await page.evaluate(() => window.setContent('<p>one three five</p>'));
    await expect(page.locator('.editor-content')).toHaveText('one three five');
    await selectWord(page);
    await field(page).click();
    await field(page).fill('15');
    await field(page).press('Enter');
    await expect(page.locator('#value')).toHaveText('<p>one <span style="font-size: 15px;">three</span> five</p>');
    await expect(page.locator('.editor-content')).toBeFocused();
    await expect(field(page)).toHaveValue('15');
  });

  test('keyboard: ↓ opens the list, arrows move, Enter applies; Escape closes, then restores', async ({ page }) => {
    await page.evaluate(() => window.setContent('<p>one three five</p>'));
    await expect(page.locator('.editor-content')).toHaveText('one three five');
    await selectWord(page);
    await field(page).focus();
    await field(page).press('ArrowDown');
    await expect(field(page)).toHaveAttribute('aria-expanded', 'true');
    const list = page.getByRole('listbox', { name: 'Font size' });
    await expect(list).toBeVisible();
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowDown'); // 9
    await expect(field(page)).toHaveAttribute('aria-activedescendant', /-o1$/);
    await page.keyboard.press('Enter');
    await expect(page.locator('#value')).toHaveText('<p>one <span style="font-size: 9px;">three</span> five</p>');
    await expect(list).toBeHidden();
    // Escape: first closes the list, then puts back the shown size and returns to the text.
    await field(page).focus();
    await field(page).press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
    await field(page).fill('40');
    await page.keyboard.press('Escape');
    await expect(field(page)).toHaveValue('9');
    await expect(page.locator('.editor-content')).toBeFocused();
    await expect(page.locator('#value')).toHaveText('<p>one <span style="font-size: 9px;">three</span> five</p>');
  });

  test('an invalid typed size is reverted and changes nothing', async ({ page }) => {
    await page.evaluate(() => window.setContent('<p>one three five</p>'));
    await expect(page.locator('.editor-content')).toHaveText('one three five');
    await selectWord(page);
    const before = await field(page).inputValue();
    for (const bad of ['200', 'abc', '4']) {
      await field(page).fill(bad);
      await field(page).press('Enter');
      await expect(field(page)).toHaveValue(before);
    }
    await expect(page.locator('#value')).toHaveText('<p>one three five</p>');
  });

  test('mouse: the arrow and a size keep the selection and apply', async ({ page }) => {
    await page.evaluate(() => window.setContent('<p>one three five</p>'));
    await expect(page.locator('.editor-content')).toHaveText('one three five');
    await selectWord(page);
    await page.getByRole('button', { name: 'Font size list' }).click();
    await page.getByRole('option', { name: '48' }).click();
    await expect(page.locator('#value')).toHaveText('<p>one <span style="font-size: 48px;">three</span> five</p>');
    await expect(field(page)).toHaveValue('48');
    await page.getByRole('button', { name: 'Font size list' }).click();
    await expect(page.getByRole('option', { name: '48' })).toHaveAttribute('aria-selected', 'true');
  });

  test('the list is not cut off by the editor frame and fontSizes changes apply after mount', async ({ page }) => {
    await page.evaluate(() => window.setFontSizes([10, 13, 17]));
    await page.getByRole('button', { name: 'Font size list' }).click();
    const options = page.getByRole('listbox', { name: 'Font size' }).getByRole('option');
    await expect(options).toHaveText(['10', '13', '17']);
    const pos = await page.evaluate(() => getComputedStyle(document.querySelector('.ae-size-list')).position);
    expect(pos).toBe('fixed');
  });
});

test.describe('1.3.0 line height (#9)', () => {
  test('the select sets the line height of the caret block and follows the caret', async ({ page }) => {
    await page.evaluate(() => window.setContent('<p>one</p><p style="line-height: 1.7;">two</p>'));
    await expect(page.locator('.editor-content p')).toHaveCount(2);
    const select = page.getByRole('combobox', { name: 'Line height' });
    await page.locator('.editor-content p').first().click();
    await expect(select).toHaveValue('');
    await select.selectOption('1.5');
    await expect(page.locator('#value')).toHaveText('<p style="line-height: 1.5;">one</p><p style="line-height: 1.7;">two</p>');
    await page.locator('.editor-content p').last().click();
    await expect(select).toHaveValue('1.7'); // a value not in the list is still shown
  });
});

test.describe('1.3.0 height limits and resizing (#10)', () => {
  const area = (page) => page.locator('.editor-content');
  const h = (page) => area(page).evaluate((el) => el.getBoundingClientRect().height);
  const long = '<p>line</p>'.repeat(60);

  test('maxHeight: the text area scrolls, the toolbar stays; changes after mount apply', async ({ page }) => {
    await page.evaluate((v) => { window.setContent(v); window.setHeight({ maxHeight: 150 }); }, long);
    await expect(area(page).locator('p')).toHaveCount(60);
    await expect.poll(() => h(page)).toBe(150);
    const scrolls = await area(page).evaluate((el) => el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY === 'auto');
    expect(scrolls).toBe(true);
    const toolbarTop = await page.locator('.editor-toolbar').evaluate((el) => el.getBoundingClientRect().top);
    await area(page).evaluate((el) => { el.scrollTop = 10000; });
    expect(await page.locator('.editor-toolbar').evaluate((el) => el.getBoundingClientRect().top)).toBe(toolbarTop);
    await page.evaluate(() => window.setHeight({ maxHeight: '300px' }));
    await expect.poll(() => h(page)).toBe(300);
    await page.evaluate(() => window.setHeight({}));
    await expect.poll(() => h(page)).toBeGreaterThan(1000); // unlimited again
  });

  test('minHeight; if it is larger than maxHeight, maxHeight wins', async ({ page }) => {
    await page.evaluate(() => { window.setContent('<p>x</p>'); window.setHeight({ minHeight: 320 }); });
    await expect.poll(() => h(page)).toBe(320);
    await page.evaluate(() => window.setHeight({ minHeight: 320, maxHeight: 120 }));
    await expect.poll(() => h(page)).toBe(120);
  });

  test('resize handle: named, keyboard and mouse, within the limits', async ({ page }) => {
    await page.evaluate(() => { window.setContent('<p>x</p>'); window.setHeight({ minHeight: 100, maxHeight: 400, resizable: true }); });
    const handle = page.getByRole('separator', { name: 'Resize editor' });
    await expect(handle).toBeVisible();
    await expect.poll(() => h(page)).toBe(100);
    await handle.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(() => h(page)).toBe(160);
    await expect(handle).toHaveAttribute('aria-valuemax', /\d+/);
    await page.keyboard.press('End');
    await expect.poll(() => h(page)).toBe(400);
    await page.keyboard.press('PageDown'); // can't pass the max
    await expect.poll(() => h(page)).toBe(400);
    await page.keyboard.press('Home');
    await expect.poll(() => h(page)).toBe(100);
    const box = await handle.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 80, { steps: 4 });
    await page.mouse.up();
    await expect.poll(() => h(page)).toBe(180);
    await page.evaluate(() => window.setHeight({ minHeight: 100, maxHeight: 400 }));
    await expect(handle).toHaveCount(0);
    await expect.poll(() => h(page)).toBe(100); // back to its natural height
  });

  test('scrolls inside flex and grid parents', async ({ page }) => {
    for (const display of ['flex', 'grid']) {
      await page.evaluate(([v, d]) => {
        const root = document.getElementById('root');
        root.style.display = d; root.style.flexDirection = 'column'; root.style.height = '1200px';
        window.setContent(v); window.setHeight({ maxHeight: 200 });
      }, [long, display]);
      await expect(area(page).locator('p')).toHaveCount(60);
      await expect.poll(() => h(page)).toBe(200);
      expect(await area(page).evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    }
  });
});

test.describe('1.3.0 list split buttons (#11)', () => {
  test('keyboard: the ▾ button opens the menu with focus on the current style; arrows, Enter apply; Escape returns', async ({ page }) => {
    await page.evaluate(() => window.setContent('<ul><li>one</li></ul>'));
    await expect(page.locator('.editor-content ul')).toHaveCount(1);
    await page.locator('.editor-content li').click();
    const arrow = page.getByRole('button', { name: 'Bullet list styles' });
    await arrow.focus();
    await page.keyboard.press('Enter');
    await expect(arrow).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('menuitemradio', { name: 'Disc' })).toBeFocused();
    await expect(page.getByRole('menuitemradio', { name: 'Disc' })).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.locator('#value')).toHaveText('<ul style="list-style-type: square;"><li>one</li></ul>');
    await expect(page.locator('.editor-content')).toBeFocused();
    await arrow.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitemradio', { name: 'Square' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(arrow).toBeFocused();
  });

  test('the old List style dropdown is gone; the menus are named and the main buttons still toggle', async ({ page }) => {
    await expect(page.locator('select[data-ae-title="List Style"]')).toHaveCount(0);
    await page.locator('.editor-content').click();
    await page.getByRole('button', { name: 'Numbered list styles' }).click();
    await page.getByRole('menuitemradio', { name: 'A, B, C', exact: true }).click();
    await expect(page.locator('#value')).toHaveText('<ol type="A"><li>Hello</li></ol>');
    await page.locator('button[data-ae-title="Numbered List"]').click();
    await expect(page.locator('#value')).toHaveText('<p>Hello</p>');
  });
});

test.describe('1.3.0 tooltips (#12)', () => {
  const tip = (page) => page.getByRole('tooltip');
  const bold = (page) => page.getByRole('button', { name: 'Bold', exact: true });

  test('name is the action, the shortcut is the description, no title is left', async ({ page }) => {
    await expect(bold(page)).toHaveAccessibleName('Bold');
    await expect(bold(page)).toHaveAccessibleDescription('Ctrl+B');
    await expect(page.getByRole('button', { name: 'Align Center', exact: true })).toHaveAccessibleDescription('');
    // (Pop-up panels such as the colour swatches keep their own titles on purpose.)
    expect(await page.locator('.editor-toolbar [title]').evaluateAll((els) => els.filter((e) => !e.closest('[data-ae-no-tooltips]')).length)).toBe(0);
    // The colour buttons (1.4.0 panel) are named buttons with tooltips.
    await expect(page.getByRole('button', { name: 'Text colour', exact: true })).toHaveAttribute('aria-haspopup', 'dialog');
  });

  test('keyboard focus shows it right away; Escape hides it; leaving hides it', async ({ page }) => {
    await page.locator('.editor-content').click();
    await page.keyboard.press('Shift+Tab'); // into the toolbar
    await bold(page).focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab'); // keyboard focus on Bold
    await expect(tip(page)).toBeVisible();
    await expect(tip(page)).toHaveText('Bold  Ctrl+B');
    await page.keyboard.press('Escape');
    await expect(tip(page)).toBeHidden();
    await page.keyboard.press('Tab');
    await expect(tip(page)).toHaveText(/^Italic/);
  });

  test('hover: shown after a short delay, stays while the pointer moves onto it, kept inside the editor', async ({ page }) => {
    const undo = page.getByRole('button', { name: 'Undo', exact: true });
    await undo.hover();
    await expect(tip(page)).toBeHidden(); // not instantly
    await expect(tip(page)).toBeVisible({ timeout: 2000 });
    await expect(tip(page)).toHaveText('Undo  Ctrl+Z');
    const [t, w] = await Promise.all([tip(page).boundingBox(), page.locator('.editor-wrapper').boundingBox()]);
    expect(t.x).toBeGreaterThanOrEqual(w.x); // the first button's tooltip doesn't hang off the left edge
    await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 5 });
    await page.waitForTimeout(300);
    await expect(tip(page)).toBeVisible();
    await page.mouse.move(t.x + t.width / 2, t.y + 200);
    await expect(tip(page)).toBeHidden();
  });

  test('tooltips={false} keeps the native titles; switching off after mount restores them', async ({ page }) => {
    await page.evaluate(() => window.setTooltips(false));
    await expect(page.locator('.editor-toolbar button[title="Bold (Ctrl+B)"]')).toHaveCount(1);
    await expect(page.locator('.ae-tooltip')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Bold (Ctrl+B)' })).toHaveCount(1);
    await page.evaluate(() => window.setTooltips(true));
    await expect(bold(page)).toHaveAccessibleDescription('Ctrl+B');
  });
});

test('1.3.0 tooltips use ⌘ on Mac (Redo is ⌘⇧Z)', async ({ browser }) => {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });
    Object.defineProperty(navigator, 'userAgentData', { get: () => ({ platform: 'macOS' }) });
  });
  const page = await context.newPage();
  page.errors = [];
  await page.goto('file://' + page_);
  await page.waitForFunction(() => window.ready);
  await expect(page.getByRole('button', { name: 'Bold', exact: true })).toHaveAccessibleDescription('⌘B');
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toHaveAccessibleDescription('⌘⇧Z');
  await context.close();
});

test.describe('1.3.0 review fixes', () => {
  const field = (page) => page.locator('input[aria-label="Font size"]');
  const selectWord = (page) => page.evaluate(() => {
    const t = document.querySelector('.editor-content p').firstChild;
    const ed = document.querySelector('.editor-content'); ed.focus();
    const r = document.createRange(); r.setStart(t, 4); r.setEnd(t, 9);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });

  test('size field: after typing, moving in the list and Enter applies the highlighted size, not the typed one', async ({ page }) => {
    await page.evaluate(() => window.setContent('<p>one three five</p>'));
    await expect(page.locator('.editor-content')).toHaveText('one three five');
    await selectWord(page);
    await field(page).fill('40');
    await field(page).press('ArrowDown');        // opens the list
    await page.keyboard.press('End');            // 72
    await page.keyboard.press('ArrowUp');        // 48
    await expect(field(page)).toHaveValue('48'); // the field shows what Enter will apply
    await expect(field(page)).toHaveAttribute('aria-activedescendant', /-o13$/);
    await page.keyboard.press('Enter');
    await expect(page.locator('#value')).toHaveText('<p>one <span style="font-size: 48px;">three</span> five</p>');
  });

  test('size field: typed size, list opened but not moved, Enter applies the typed size', async ({ page }) => {
    await page.evaluate(() => window.setContent('<p>one three five</p>'));
    await expect(page.locator('.editor-content')).toHaveText('one three five');
    await selectWord(page);
    await field(page).fill('40');
    await field(page).press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.locator('#value')).toHaveText('<p>one <span style="font-size: 40px;">three</span> five</p>');
  });

  test('list menu closed by a scroll or resize returns keyboard focus to its ▾ button', async ({ page }) => {
    await page.locator('.editor-content').click();
    const arrow = page.getByRole('button', { name: 'Numbered list styles' });
    for (const event of ['scroll', 'resize']) {
      await arrow.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menuitemradio').first()).toBeFocused();
      await page.evaluate((ev) => window.dispatchEvent(new Event(ev)), event);
      await expect(page.getByRole('menu')).toBeHidden();
      await expect(arrow).toBeFocused();
    }
  });

  test('a manually resized height is clamped when the limits change, and stays clamped after removing them', async ({ page }) => {
    const h = () => page.locator('.editor-content').evaluate((el) => el.getBoundingClientRect().height);
    await page.evaluate(() => { window.setContent('<p>x</p>'); window.setHeight({ minHeight: 100, maxHeight: 400, resizable: true }); });
    await page.getByRole('separator', { name: 'Resize editor' }).focus();
    await page.keyboard.press('End');
    await expect.poll(h).toBe(400);
    await page.evaluate(() => window.setHeight({ minHeight: 100, maxHeight: 150, resizable: true }));
    await expect.poll(h).toBe(150);
    await page.evaluate(() => window.setHeight({ minHeight: 100, resizable: true })); // max removed
    await expect.poll(h).toBe(150); // not back to 400
    await page.evaluate(() => window.setHeight({ minHeight: 220, resizable: true }));
    await expect.poll(h).toBe(220); // a larger minimum still wins over the kept height
  });
});

test.describe('1.3.0 manual-test fixes', () => {
  const area = (page) => page.locator('.editor-content');
  const hrButton = (page) => page.getByRole('button', { name: 'Horizontal Rule' });
  const bullet = (page) => page.locator('button[data-ae-title="Bullet List"]');
  const atEndOf = async (page, html) => {
    await page.evaluate((v) => window.setContent(v), html);
    await area(page).locator('p').first().click();
    await page.keyboard.press('End');
  };

  test('typing after inserting a horizontal line goes into a new paragraph below it', async ({ page }) => {
    await atEndOf(page, '<p>Hello</p>');
    await hrButton(page).click();
    await page.keyboard.type('next');
    await expect(page.locator('#value')).toHaveText('<p>Hello</p><hr><p>next</p>');
  });

  test('horizontal line, then a bullet: the list starts below the line', async ({ page }) => {
    await atEndOf(page, '<p>Hello</p>');
    await hrButton(page).click();
    await bullet(page).click();
    await page.keyboard.type('aaa');
    await expect(page.locator('#value')).toHaveText('<p>Hello</p><hr><ul><li>aaa</li></ul>');
  });

  test('clicking on a line, then a bullet: a new item next to the line; the line is never put in the list', async ({ page }) => {
    await page.evaluate(() => window.setContent('<p>Hello</p><hr><p>after</p>'));
    await area(page).locator('hr').click();
    await bullet(page).click();
    await page.keyboard.type('aaa');
    const out = await page.locator('#value').textContent();
    expect(out).not.toMatch(/<li>[^<]*<hr>|<li><hr>/);
    expect(out).toMatch(/<ul><li>aaa<\/li><\/ul>/);
    expect(out).toContain('<hr>');
    expect(out).toContain('<p>after</p>');
  });

  test('code blocks are readable in both themes: text in the theme colour on a light tint', async ({ page }) => {
    await page.evaluate(() => window.setContent('<pre>code here</pre>'));
    const look = () => area(page).locator('pre').evaluate((el) => {
      const cs = getComputedStyle(el);
      return { color: cs.color, content: getComputedStyle(el.parentElement).color, bg: cs.backgroundColor };
    });
    let l = await look();
    expect(l.color).toBe(l.content);
    expect(l.bg).toMatch(/^rgba\(12[78], 12[78], 12[78], 0\.12\)$/); // a light tint, not a dark box
    await page.evaluate(() => { const w = document.querySelector('.editor-wrapper'); w.style.setProperty('--ae-content-color', '#e5e7eb'); w.style.setProperty('--ae-content-bg', '#0f172a'); });
    l = await look();
    expect(l.color).toBe('rgb(229, 231, 235)'); // follows the dark theme's text colour
  });
});

test.describe('1.3.0: horizontal line ends the current block; leaving code blocks', () => {
  const area = (page) => page.locator('.editor-content');
  const value = (page) => page.locator('#value');
  const hr = (page) => page.getByRole('button', { name: 'Horizontal Rule' }).click();
  const load = async (page, html) => {
    await page.evaluate((v) => window.setContent(v), html);
    // Wait until React has applied this content (not the previous one).
    await expect.poll(() => area(page).evaluate((el) => el.innerHTML)).toBe(html);
  };
  const caretAt = (page, selector, offset) => page.evaluate(([sel, off]) => {
    const el = document.querySelector('.editor-content ' + sel);
    const ed = document.querySelector('.editor-content'); ed.focus();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const t = walker.nextNode();
    const r = document.createRange();
    if (off === 'end') { r.selectNodeContents(t || el); r.collapse(false); } else { r.setStart(t, off); r.collapse(true); }
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }, [selector, offset]);

  test('at the end of a level-3 list item: the list ends, the line follows it, typing goes below', async ({ page }) => {
    await load(page, '<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li></ul>');
    await caretAt(page, 'li li li', 'end');
    await hr(page);
    await page.keyboard.type('x');
    await expect(value(page)).toHaveText('<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li></ul><hr><p>x</p>');
  });

  test('in the middle of a numbered list: split around the line, numbering continues', async ({ page }) => {
    await load(page, '<ol><li>one</li><li>two</li><li>three</li></ol>');
    await caretAt(page, 'li:nth-child(2)', 'end');
    await hr(page);
    await expect(value(page)).toHaveText('<ol><li>one</li><li>two</li></ol><hr><ol start="3"><li>three</li></ol>');
    expect(await page.evaluate(() => getSelection().anchorNode.textContent)).toBe('three'); // caret at the next part
  });

  test('in a code block: at the end, the line goes after it; in the middle, the block is split', async ({ page }) => {
    await load(page, '<pre>code</pre>');
    await caretAt(page, 'pre', 'end');
    await hr(page);
    await page.keyboard.type('x');
    await expect(value(page)).toHaveText('<pre>code</pre><hr><p>x</p>');
    await load(page, '<pre>abcd</pre>');
    await caretAt(page, 'pre', 2);
    await hr(page);
    await expect(value(page)).toHaveText('<pre>ab</pre><hr><pre>cd</pre>');
  });

  test('in a paragraph: middle splits it; at the start the line goes before it; an empty line is replaced', async ({ page }) => {
    await load(page, '<p>Hello world</p>');
    await caretAt(page, 'p', 5);
    await hr(page);
    await expect(value(page)).toHaveText('<p>Hello</p><hr><p> world</p>');
    await load(page, '<p>Hello</p>');
    await caretAt(page, 'p', 0);
    await hr(page);
    await expect(value(page)).toHaveText('<hr><p>Hello</p>');
    await load(page, '<p>a</p><p><br></p><p>b</p>');
    await page.evaluate(() => {
      const p = document.querySelectorAll('.editor-content p')[1]; document.querySelector('.editor-content').focus();
      const r = document.createRange(); r.setStart(p, 0); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
    await hr(page);
    await expect(value(page)).toHaveText('<p>a</p><hr><p><br></p><p>b</p>'); // the empty line became the line; typing continues below it
  });

  test('inserting a line is one undo step', async ({ page }) => {
    await load(page, '<ul><li>a</li><li>b</li></ul>');
    await caretAt(page, 'li', 'end');
    await hr(page);
    await page.evaluate(() => window.editor ? null : null);
    await page.keyboard.press('ControlOrMeta+Z');
    await expect(value(page)).toHaveText('<ul><li>a</li><li>b</li></ul>');
  });

  test('code block: Enter on the empty last line leaves it; one Enter still adds a line inside', async ({ page }) => {
    await load(page, '<pre>code</pre>');
    await caretAt(page, 'pre', 'end');
    await page.keyboard.press('Enter');
    await page.keyboard.type('more');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('after');
    const out = await value(page).textContent();
    expect(out).toMatch(/^<pre>code(<br>|\n)more<\/pre><p>after<\/p>$/);
  });

  test('↓ at the end of a code block that is the last element adds a paragraph below', async ({ page }) => {
    await load(page, '<p>a</p><pre>code</pre>');
    await caretAt(page, 'pre', 'end');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('x');
    await expect(value(page)).toHaveText('<p>a</p><pre>code</pre><p>x</p>');
  });
});

test.describe('1.4.0 colour panel (#13)', () => {
  const textBtn = (page) => page.getByRole('button', { name: 'Text colour' });
  const panel = (page) => page.getByRole('dialog', { name: 'Text colour' });
  const load = async (page, html) => {
    await page.evaluate((v) => window.setContent(v), html);
    await expect.poll(() => page.locator('.editor-content').evaluate((el) => el.innerHTML)).toBe(html);
  };
  const selectWord = (page) => page.evaluate(() => {
    const t = document.querySelector('.editor-content p').firstChild;
    document.querySelector('.editor-content').focus();
    const r = document.createRange(); r.setStart(t, 4); r.setEnd(t, 9);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });

  test('a swatch applies to the selection (kept while the panel is open); it then shows under Recent', async ({ page }) => {
    await load(page, '<p>one three five</p>');
    await selectWord(page);
    await textBtn(page).click();
    await expect(panel(page)).toBeVisible();
    await panel(page).getByRole('button', { name: 'Red', exact: true }).click();
    await expect(panel(page)).toBeHidden();
    await expect(page.locator('#value')).toHaveText(/^<p>one <font color="#ff0000">three<\/font> five<\/p>$/);
    await textBtn(page).click();
    await expect(panel(page).getByRole('group', { name: 'Recent colours' }).getByRole('button', { name: 'Red', exact: true })).toBeVisible();
    await expect(panel(page).getByRole('group', { name: 'Colours', exact: true }).getByRole('button', { name: 'Red', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('keyboard: Enter opens with focus on a swatch, arrows move, Enter applies; Escape returns to the button', async ({ page }) => {
    await load(page, '<p>one three five</p>');
    await selectWord(page);
    await textBtn(page).focus();
    await page.keyboard.press('Enter');
    await expect(panel(page).getByRole('button', { name: 'Black', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowDown');  // Red berry
    await page.keyboard.press('ArrowRight'); // Red
    await expect(panel(page).getByRole('button', { name: 'Red', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#value')).toContainText('<font color="#ff0000">three</font>');
    await expect(page.locator('.editor-content')).toBeFocused();
    await textBtn(page).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(textBtn(page)).toBeFocused();
  });

  test('Default removes the colour; None removes a highlight', async ({ page }) => {
    await load(page, '<p>one <span style="color: rgb(255, 0, 0); background-color: rgb(255, 255, 0);">three</span> five</p>');
    await page.evaluate(() => {
      const t = document.querySelector('.editor-content span').firstChild;
      const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 5);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
    await textBtn(page).click();
    await panel(page).getByRole('button', { name: /^Default colour/ }).click();
    await expect(page.locator('#value')).toHaveText('<p>one <span style="background-color: rgb(255, 255, 0);">three</span> five</p>');
    await page.getByRole('button', { name: 'Highlight colour' }).click();
    await page.getByRole('dialog', { name: 'Highlight colour' }).getByRole('button', { name: /^No highlight/ }).click();
    await expect(page.locator('#value')).toHaveText('<p>one three five</p>');
  });

  test('custom hex: invalid input is flagged, a valid one applies', async ({ page }) => {
    await load(page, '<p>one three five</p>');
    await selectWord(page);
    await textBtn(page).click();
    const hex = panel(page).getByRole('textbox', { name: 'Hex colour' });
    await hex.fill('zz12');
    await hex.press('Enter');
    await expect(hex).toHaveAttribute('aria-invalid', 'true');
    await hex.fill('#12ab34');
    await hex.press('Enter');
    await expect(page.locator('#value')).toContainText('<font color="#12ab34">three</font>');
  });

  test('colors / colorColumns / recentColors props, also after mount', async ({ page }) => {
    await page.evaluate(() => window.setColorProps({ colors: [{ value: '#123456', name: 'Brand blue' }, { value: '#abcdef', name: 'Brand light' }], colorColumns: 2, recentColors: 0 }));
    await load(page, '<p>one three five</p>');
    await selectWord(page);
    await textBtn(page).click();
    const swatches = panel(page).getByRole('group', { name: 'Colours', exact: true }).getByRole('button');
    await expect(swatches).toHaveCount(2);
    await swatches.first().click();
    await textBtn(page).click();
    await expect(panel(page).getByRole('group', { name: 'Recent colours' })).toBeHidden(); // recentColors: 0
  });
});

test.describe('1.4.0 horizontal line options (#14)', () => {
  const load = async (page, html) => {
    await page.evaluate((v) => window.setContent(v), html);
    await expect.poll(() => page.locator('.editor-content').evaluate((el) => el.innerHTML)).toBe(html);
  };
  const editPanel = (page) => page.getByRole('dialog', { name: 'Edit horizontal line' });
  // Compared as drawn: browsers write the same styles in different forms (shorthand or not).
  const lineLook = (page) => page.locator('.editor-content hr').first().evaluate((h) => {
    const c = getComputedStyle(h); return [c.borderTopStyle, c.borderTopWidth, c.borderTopColor, h.style.width || '100%'];
  });

  test('clicking a line selects it and opens its options; changes apply; Delete line removes it', async ({ page }) => {
    await load(page, '<p>Above</p><hr><p>Below</p>');
    await page.locator('.editor-content hr').click();
    await expect(editPanel(page)).toBeVisible();
    await editPanel(page).getByRole('button', { name: 'Dotted' }).click();
    await editPanel(page).getByRole('button', { name: '50%' }).click();
    await expect.poll(() => lineLook(page)).toEqual(['dotted', '1px', 'rgb(156, 163, 175)', '50%']);
    await expect(editPanel(page).getByRole('button', { name: 'Dotted' })).toHaveAttribute('aria-pressed', 'true');
    await editPanel(page).getByRole('button', { name: 'Delete line' }).click();
    await expect(page.locator('#value')).toHaveText('<p>Above</p><p>Below</p>');
    await page.keyboard.press('ControlOrMeta+Z'); // one undo step brings it back, with its style
    await expect(page.locator('#value')).toContainText('dotted');
  });

  test('keyboard: Delete on a selected line removes it; Escape leaves it with the caret below', async ({ page }) => {
    await load(page, '<p>Above</p><hr><p>Below</p>');
    await page.locator('.editor-content hr').click();
    await page.keyboard.press('Escape');
    await page.keyboard.type('X');
    await expect(page.locator('#value')).toHaveText('<p>Above</p><hr><p>XBelow</p>');
    await page.locator('.editor-content hr').click();
    await page.keyboard.press('Delete');
    await expect(page.locator('#value')).toHaveText('<p>Above</p><p>XBelow</p>');
  });

  test('the ▾ without a line next to the caret: pick options, then Insert line', async ({ page }) => {
    await load(page, '<p>Text here</p>');
    await page.locator('.editor-content p').click();
    await page.keyboard.press('End');
    await page.getByRole('button', { name: 'Horizontal line options' }).click();
    const panel = page.getByRole('dialog', { name: 'Insert horizontal line' });
    await panel.getByRole('button', { name: 'Dashed' }).click();
    await panel.getByRole('button', { name: 'Red' }).click();
    await panel.getByRole('button', { name: 'Insert line' }).click();
    await expect(page.locator('#value')).toContainText('<p>Text here</p><hr style="');
    await expect.poll(() => lineLook(page)).toEqual(['dashed', '1px', 'rgb(220, 38, 38)', '100%']);
  });

  test('keyboard: caret next to a line, the ▾ edits that line', async ({ page }) => {
    await load(page, '<p>a</p><hr><p>b</p>');
    await page.locator('.editor-content p').last().click();
    await page.keyboard.press('Home');
    const arrow = page.getByRole('button', { name: 'Horizontal line options' });
    await arrow.focus();
    await page.keyboard.press('Enter');
    const panel = page.getByRole('dialog', { name: 'Edit horizontal line' });
    await expect(panel.getByRole('button', { name: 'Solid' })).toBeFocused();
    await panel.getByRole('button', { name: '4 px' }).press('Enter');
    await expect.poll(() => lineLook(page)).toEqual(['solid', '4px', 'rgb(156, 163, 175)', '100%']);
    await page.keyboard.press('Escape');
    await expect(arrow).toBeFocused();
  });
});

test.describe('1.4.0 preview when closed (#15)', () => {
  const load = async (page, html) => {
    await page.evaluate((v) => window.setContent(v), html);
    await expect.poll(() => page.locator('.editor-content').evaluate((el) => el.innerHTML)).toBe(html);
  };
  const preview = (page) => page.getByRole('region', { name: 'Preview' });
  const close = (page) => page.getByRole('button', { name: 'Close Editor' }).click();
  const events = (page) => page.evaluate(() => window.events.splice(0));

  test('uncontrolled: Close shows the formatted preview without toolbar; a click reopens with the caret at the end', async ({ page }) => {
    await page.evaluate(() => window.setPreview({ previewOnClose: true }));
    await load(page, '<p>Hello <b>bold</b></p>');
    await close(page);
    await expect(preview(page)).toBeVisible();
    await expect(preview(page).locator('b')).toHaveText('bold');
    await expect(page.locator('.editor-toolbar')).toBeHidden();
    await preview(page).click();
    await expect(preview(page)).toHaveCount(0);
    await expect(page.locator('.editor-toolbar')).toBeVisible();
    await page.keyboard.type('!'); // caret at the end
    await expect(page.locator('#value')).toHaveText('<p>Hello <b>bold!</b></p>');
    expect(await events(page)).toEqual(['close', 'open']);
  });

  test('a link in the preview opens and does not reopen the editor', async ({ page, context }) => {
    await page.evaluate(() => window.setPreview({ previewOnClose: true }));
    await load(page, '<p>see <a href="https://example.com/" target="_blank" rel="noopener noreferrer">site</a></p>');
    await close(page);
    const popup = context.waitForEvent('page');
    await preview(page).getByRole('link', { name: 'site' }).click();
    (await popup).close();
    await expect(preview(page)).toBeVisible(); // still closed
    expect(await events(page)).toEqual(['close']);
  });

  test('keyboard: the Edit button reopens; with showReopenButton false it shows only on keyboard focus', async ({ page }) => {
    await page.evaluate(() => window.setPreview({ previewOnClose: true, showReopenButton: false }));
    await load(page, '<p>text</p>');
    await close(page);
    const edit = page.getByRole('button', { name: 'Edit' });
    expect((await edit.boundingBox()).width).toBeLessThanOrEqual(1); // visually hidden
    await edit.focus();
    expect((await edit.boundingBox()).width).toBeGreaterThan(10);
    await page.keyboard.press('Enter');
    await expect(page.locator('.editor-toolbar')).toBeVisible();
  });

  test('controlled: the editor only asks; the app decides', async ({ page }) => {
    await page.evaluate(() => window.setPreview({ previewOnClose: true, open: false }));
    await load(page, '<p>text</p>');
    await expect(preview(page)).toBeVisible();
    await preview(page).click();
    await expect(preview(page)).toBeVisible(); // not until the app says so
    expect(await events(page)).toEqual(['open']);
    await page.evaluate(() => window.setPreview({ previewOnClose: true, open: true }));
    await expect(page.locator('.editor-toolbar')).toBeVisible();
    await close(page);
    await expect(page.locator('.editor-toolbar')).toBeVisible(); // still open: the app controls it
    expect(await events(page)).toEqual(['close']);
  });

  test('the preview follows content updates; empty content shows the placeholder', async ({ page }) => {
    await page.evaluate(() => window.setPreview({ previewOnClose: true }));
    await load(page, '<p>first</p>');
    await close(page);
    await page.evaluate(() => window.setContent('<p>second</p>'));
    await expect(preview(page)).toHaveText('second');
    await page.evaluate(() => window.setContent(''));
    await expect(preview(page).locator('.ae-preview-placeholder')).toHaveText('Start typing...');
  });
});

test.describe('1.4.0 review: preview options changing at runtime; eyedropper', () => {
  const preview = (page) => page.locator('.ae-preview');
  const toolbar = (page) => page.locator('.editor-toolbar');

  test('turning previewOnClose off while in preview shows the editor; turning it on again starts open', async ({ page }) => {
    await page.evaluate(() => { window.setPreview({ previewOnClose: true }); window.setContent('<p>x</p>'); });
    await page.getByRole('button', { name: 'Close Editor' }).click();
    await expect(preview(page)).toBeVisible();
    await page.evaluate(() => window.setPreview({}));
    await expect(toolbar(page)).toBeVisible();
    await expect(preview(page)).toHaveCount(0);
    await page.evaluate(() => window.setPreview({ previewOnClose: true }));
    await expect(toolbar(page)).toBeVisible();
    await expect(preview(page)).toHaveCount(0);
  });

  test('changing open while in preview: true shows the editor, false shows the preview again', async ({ page }) => {
    await page.evaluate(() => { window.setPreview({ previewOnClose: true, open: false }); window.setContent('<p>x</p>'); });
    await expect(preview(page)).toBeVisible();
    await page.evaluate(() => window.setPreview({ previewOnClose: true, open: true }));
    await expect(toolbar(page)).toBeVisible();
    await page.evaluate(() => window.setPreview({ previewOnClose: true, open: false }));
    await expect(preview(page)).toBeVisible();
    await expect(toolbar(page)).toBeHidden();
    expect(await page.evaluate(() => window.events.splice(0))).toEqual([]); // the app changed it: no events
  });

  test('eyedropper (browser API faked): picking applies the colour; cancelling changes nothing', async ({ browser }) => {
    const context = await browser.newContext();
    await context.addInitScript(() => {
      window.__pick = '#336699';
      window.EyeDropper = class { open() { return window.__pick ? Promise.resolve({ sRGBHex: window.__pick }) : Promise.reject(new DOMException('cancelled', 'AbortError')); } };
    });
    const page = await context.newPage();
    await page.goto('file://' + page_);
    await page.waitForFunction(() => window.ready);
    await page.evaluate(() => window.setContent('<p>one three five</p>'));
    await expect.poll(() => page.locator('.editor-content').evaluate((el) => el.innerHTML)).toBe('<p>one three five</p>');
    const select = () => page.evaluate(() => {
      const t = document.querySelector('.editor-content p').firstChild; document.querySelector('.editor-content').focus();
      const r = document.createRange(); r.setStart(t, 4); r.setEnd(t, 9); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
    await select();
    await page.evaluate(() => { window.__pick = null; });
    await page.getByRole('button', { name: 'Text colour' }).click();
    await page.getByRole('button', { name: 'Pick a colour from the screen' }).click();
    await expect(page.locator('#value')).toHaveText('<p>one three five</p>'); // cancelled
    await page.evaluate(() => { window.__pick = '#336699'; });
    await page.getByRole('button', { name: 'Pick a colour from the screen' }).click();
    await expect(page.locator('#value')).toContainText('<font color="#336699">three</font>');
    await context.close();
  });
});

test.describe('1.5.0 table UI (#31)', () => {
  const load = async (page, html) => {
    await page.evaluate((v) => window.setContent(v), html);
    await expect.poll(() => page.locator('.editor-content').evaluate((el) => el.innerHTML)).toBe(html);
  };
  const value = (page) => page.locator('#value');
  const cells = (page) => page.getByRole('group', { name: 'Table cells' });

  test('picker inserts; cell buttons appear in the toolbar only in a table; the gear opens the table options', async ({ page }) => {
    await load(page, '<p>Text</p>');
    await page.locator('.editor-content p').click();
    await page.keyboard.press('End');
    await expect(cells(page)).toBeHidden();
    await page.getByRole('button', { name: 'Table', exact: true }).click();
    const insert = page.getByRole('dialog', { name: 'Insert table' });
    await insert.locator('.ae-table-picker-cell[data-r="2"][data-c="4"]').click();
    await expect(insert).toBeHidden();
    await expect(value(page)).toContainText('<thead><tr><th ');
    await expect(cells(page)).toBeVisible();
    await page.keyboard.type('Name');
    await cells(page).getByRole('button', { name: 'Insert row below' }).click();
    expect(await page.locator('.editor-content tr').count()).toBe(3);
    await cells(page).getByRole('button', { name: 'Insert column right' }).click();
    expect(await page.locator('.editor-content tr').first().locator('th').count()).toBe(5);
    // The gear sits at the table's top-right corner, even with the caret outside the table.
    await page.locator('.editor-content p').first().click();
    await expect(cells(page)).toBeHidden();
    const gear = page.getByRole('button', { name: 'Table options' });
    await expect(gear).toBeVisible();
    const [g, t] = [await gear.boundingBox(), await page.locator('.editor-content table').boundingBox()];
    expect(Math.abs(g.x + g.width - (t.x + t.width))).toBeLessThan(2);
    await gear.click();
    const opts = page.getByRole('dialog', { name: 'Table options' });
    await expect(opts.getByRole('button', { name: 'Header row' })).toHaveAttribute('aria-pressed', 'true');
    await opts.getByRole('button', { name: 'Header row' }).click();
    await expect(value(page)).not.toContainText('<thead>');
    await expect(opts.getByRole('button', { name: 'Insert below' })).toHaveCount(0); // cell options live in the toolbar now
    await expect(value(page)).not.toContainText('gear');
  });

  test('keyboard: arrows size the picker, Enter inserts; the toolbar button opens the options; Escape returns focus', async ({ page }) => {
    await load(page, '<p>Text</p>');
    await page.locator('.editor-content p').click();
    await page.keyboard.press('End');
    const btn = page.getByRole('button', { name: 'Table', exact: true });
    await btn.focus();
    await page.keyboard.press('Enter');
    const picker = page.getByRole('slider', { name: /Table size/ });
    await expect(picker).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowDown');
    await expect(picker).toHaveAttribute('aria-valuetext', '4 rows by 2 columns');
    await page.keyboard.press('Enter');
    expect(await page.locator('.editor-content tr').count()).toBe(4);
    await btn.focus();
    await page.keyboard.press('Enter');
    const opts = page.getByRole('dialog', { name: 'Table options' });
    await expect(opts.getByRole('button', { name: 'Header row' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(btn).toBeFocused();
  });

  test('merge / split from the toolbar; cell colour and vertical alignment menus; width from the gear', async ({ page }) => {
    await load(page, '<table><tbody><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></tbody></table>');
    await page.locator('.editor-content td').first().click();
    await expect(cells(page).getByRole('button', { name: 'Merge cells' })).toBeDisabled();
    await cells(page).getByRole('button', { name: 'Cell colour' }).click();
    await page.getByRole('group', { name: 'Cell colour' }).getByRole('button', { name: 'Yellow' }).click();
    await expect(value(page)).toContainText('background-color: rgb(254, 249, 195)');
    await cells(page).getByRole('button', { name: 'Vertical alignment' }).click();
    await page.getByRole('group', { name: 'Vertical alignment' }).getByRole('button', { name: 'Align bottom' }).click();
    await expect(value(page)).toContainText('vertical-align: bottom');
    await page.locator('.editor-content td').first().click();
    await page.keyboard.down('Shift');
    await page.locator('.editor-content td').nth(1).click();
    await page.keyboard.up('Shift');
    await expect(cells(page).getByRole('button', { name: 'Merge cells' })).toBeEnabled();
    await cells(page).getByRole('button', { name: 'Merge cells' }).click();
    await expect(value(page)).toContainText('colspan="2"');
    await cells(page).getByRole('button', { name: 'Split cell' }).click();
    await expect(value(page)).not.toContainText('colspan');
    await page.getByRole('button', { name: 'Table options' }).click();
    await page.getByRole('dialog', { name: 'Table options' }).getByRole('button', { name: 'Width 50%' }).click();
    await expect(value(page)).toContainText('width: 50%');
  });

  test('one gear per table; none in preview; gears follow scrolling inside the editor', async ({ page }) => {
    await page.evaluate(() => window.setImageProps({ maxHeight: 160, previewOnClose: true }));
    const T = '<table><tbody><tr><td>a</td></tr></tbody></table>';
    await load(page, `${T}<p>1</p><p>2</p><p>3</p><p>4</p><p>5</p>${T}`);
    const gears = page.locator('.ae-table-gear');
    await expect(gears).toHaveCount(2);
    await expect(gears.nth(0)).toBeVisible();
    await expect(gears.nth(1)).toBeHidden(); // second table below the fold of the text area
    await page.locator('.editor-content').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect(gears.nth(1)).toBeVisible();
    await expect(gears.nth(0)).toBeHidden();
    await page.getByRole('button', { name: 'Close Editor' }).click();
    await expect(gears.nth(0)).toBeHidden();
    await expect(gears.nth(1)).toBeHidden();
  });
});

test.describe('1.5.0 image UI (#32)', () => {
  const load = async (page, html) => {
    await page.evaluate((v) => window.setContent(v), html);
    await expect.poll(() => page.locator('.editor-content').evaluate((el) => el.innerHTML)).toBe(html);
  };
  const value = (page) => page.locator('#value');
  const png = async (page, w = 40, h = 30) => Buffer.from(await page.evaluate(async ([w, h]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').fillRect(0, 0, w, h);
    return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r))).arrayBuffer())];
  }, [w, h]));
  const bar = (page) => page.getByRole('toolbar', { name: 'Image options' });

  test('choose a file: embedded; the compact bar sets size, alignment and alt text', async ({ page }) => {
    await load(page, '<p>Text</p>');
    await page.locator('.editor-content p').click();
    await page.keyboard.press('End');
    await page.getByRole('button', { name: 'Image', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Insert image' });
    await expect(dialog.getByRole('button', { name: 'Choose from computer…' })).toBeFocused();
    await dialog.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: await png(page) });
    await expect(value(page)).toContainText('<p>Text<img src="data:image/png;base64,');
    await expect(dialog).toBeHidden();
    await expect(bar(page)).toBeVisible();
    expect((await bar(page).boundingBox()).height).toBeLessThan(48); // one compact row
    await bar(page).getByRole('button', { name: 'Width 50%' }).click();
    await bar(page).getByRole('button', { name: 'Align centre' }).click();
    await expect(bar(page).getByRole('button', { name: 'Width 50%' })).toHaveAttribute('aria-pressed', 'true');
    await bar(page).getByRole('button', { name: 'Alt text' }).click();
    await expect(bar(page).getByRole('textbox', { name: 'Alt text' })).toBeFocused();
    await page.keyboard.type('A black box');
    await page.keyboard.press('Enter');
    await expect(value(page)).toContainText('alt="A black box" style="width: 50%; display: block; margin-left: auto; margin-right: auto;"');
    await expect(bar(page).getByRole('textbox', { name: 'Alt text' })).toBeHidden();
    // Focus is back on the image: Delete removes it.
    await page.keyboard.press('Delete');
    await expect(value(page)).not.toContainText('<img');
    await expect(bar(page)).toBeHidden();
  });

  test('a refused file: the reason is shown in the dialog and passed to onImageError', async ({ page }) => {
    await page.evaluate(() => {
      window.imageErrors = [];
      window.setImageProps({ onImageError: (e) => window.imageErrors.push(e.code, e instanceof window.RootImageError) });
    });
    await load(page, '<p>Text</p>');
    await page.locator('.editor-content p').click();
    await page.getByRole('button', { name: 'Image', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Insert image' });
    await dialog.locator('input[type=file]').setInputFiles({ name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
    await expect(dialog.getByRole('status')).toHaveText('Only PNG, JPEG, GIF and WebP images can be added.');
    // true: the error is an instance of the ImageError exported from the package root (1.5.3: one shared core).
    expect(await page.evaluate(() => window.imageErrors)).toEqual(['type', true]);
    await expect(value(page)).not.toContainText('<img');
  });

  test('onImageUpload: the URL it returns is used; address + alt from the dialog', async ({ page }) => {
    await page.evaluate(() => window.setImageProps({ onImageUpload: async (f) => { window.uploaded = [f.name, f.type]; return '/uploads/1.png'; } }));
    await load(page, '<p>Text</p>');
    await page.locator('.editor-content p').click();
    await page.keyboard.press('End');
    await page.getByRole('button', { name: 'Image', exact: true }).click();
    await page.getByRole('dialog', { name: 'Insert image' }).locator('input[type=file]').setInputFiles({ name: 'my photo.png', mimeType: 'image/png', buffer: await png(page) });
    await expect(value(page)).toContainText('<img src="/uploads/1.png" alt="">');
    expect(await page.evaluate(() => window.uploaded)).toEqual(['my_photo.png', 'image/png']);
    await page.locator('.editor-content p').click({ position: { x: 2, y: 5 } });
    await page.getByRole('button', { name: 'Image', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Insert image' });
    await dialog.getByRole('textbox', { name: 'Image address' }).fill('javascript:alert(1)');
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('status')).toHaveText('This image address is not allowed.');
    await dialog.getByRole('textbox', { name: 'Image address' }).fill('https://example.com/b.png');
    await dialog.getByRole('textbox', { name: /Alt text/ }).fill('B');
    await dialog.getByRole('button', { name: 'Insert' }).click();
    await expect(value(page)).toContainText('<img src="https://example.com/b.png" alt="B">');
  });

  test('typing alt text then clicking another image applies it to the first one', async ({ page }) => {
    const src = 'data:image/png;base64,' + (await png(page, 20, 20)).toString('base64');
    await load(page, `<p><img src="${src}" alt="a"> and <img src="${src}" alt="b"></p>`);
    await page.locator('.editor-content img').first().click();
    await bar(page).getByRole('button', { name: 'Alt text' }).click();
    await bar(page).getByRole('textbox', { name: 'Alt text' }).fill('First');
    await page.locator('.editor-content img').nth(1).click();
    await expect.poll(() => page.locator('.editor-content img').evaluateAll((l) => l.map((i) => i.alt))).toEqual(['First', 'b']);
  });

  test('a tall image in a scrolling editor: the bar stays inside the visible text area', async ({ page }) => {
    await page.evaluate(() => window.setImageProps({ maxHeight: 300 }));
    const src = 'data:image/png;base64,' + (await png(page, 300, 900)).toString('base64');
    await load(page, `<p>top</p><p><img src="${src}" alt=""></p><p>end</p>`);
    await page.locator('.editor-content img').click({ position: { x: 20, y: 20 } });
    const area = await page.locator('.editor-content').boundingBox();
    for (const scroll of [0, 300, 99999]) {
      await page.locator('.editor-content').evaluate((el, y) => { el.scrollTop = y; }, scroll);
      await page.waitForTimeout(100);
      const b = await bar(page).boundingBox();
      if (!b) continue; // hidden when the image is scrolled out
      expect(b.y).toBeGreaterThanOrEqual(area.y);
      expect(b.y + b.height).toBeLessThanOrEqual(area.y + area.height + 1);
    }
  });
});

test.describe('1.5.0 maxLength / maxWords (#17)', () => {
  test('counter shows the limit; an edit over it is undone and announced', async ({ page }) => {
    await page.evaluate(() => { window.hits = []; window.setImageProps({ maxLength: 8, maxWords: 3, onLimitReached: (i) => window.hits.push(i.limit) }); });
    await page.evaluate(() => window.setContent('<p>Hello</p>'));
    await expect(page.locator('.ae-status-bar')).toContainText('Words: 1 / 3');
    await expect(page.locator('.ae-status-bar')).toContainText('Characters: 5 / 8');
    await page.locator('.editor-content p').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' you there');
    await expect(page.locator('#value')).toHaveText('<p>Hello yo</p>');
    await expect(page.getByRole('status').filter({ hasText: 'limit' })).toHaveText('Character limit reached (8).');
    await expect(page.locator('.ae-status-bar .ae-limit-near')).toHaveText('Characters: 8 / 8');
    expect(await page.evaluate(() => window.hits[0])).toBe('maxLength');
  });
});

test.describe('1.5.0 fullscreen (#18)', () => {
  test('opt-in button: fills the window, page scroll paused; Escape (or the button) leaves', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Fullscreen' })).toHaveCount(0);
    await page.evaluate(() => { window.fs = []; window.setImageProps({ fullscreenButton: true, onFullscreenChange: (on) => window.fs.push(on), maxHeight: 120 }); });
    const btn = page.getByRole('button', { name: 'Fullscreen' });
    await btn.click();
    const box = await page.locator('.editor-wrapper').boundingBox();
    expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, 1280, 720]);
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('hidden');
    const content = await page.locator('.editor-content').boundingBox();
    expect(content.height).toBeGreaterThan(400); // maxHeight doesn't apply in fullscreen
    await page.getByRole('button', { name: 'Exit fullscreen' }).click();
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    await btn.click(); // by mouse: Escape works without clicking into the editor first
    await page.keyboard.press('Escape');
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('');
    expect(await page.evaluate(() => window.fs)).toEqual([true, false, true, false]);
  });
});

test.describe('1.5.0 review: several files from the image picker', () => {
  test('three files chosen at once give three images, in order', async ({ page }) => {
    await page.evaluate(() => window.setContent('<p>Text</p>'));
    await page.locator('.editor-content p').click();
    await page.keyboard.press('End');
    const file = async (w) => ({ name: `${w}.png`, mimeType: 'image/png', buffer: Buffer.from(await page.evaluate(async (w) => {
      const c = document.createElement('canvas'); c.width = w; c.height = 10; c.getContext('2d').fillRect(0, 0, w, 10);
      return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r))).arrayBuffer())];
    }, w)) });
    await page.getByRole('button', { name: 'Image', exact: true }).click();
    await page.getByRole('dialog', { name: 'Insert image' }).locator('input[type=file]').setInputFiles([await file(10), await file(20), await file(30)]);
    await expect.poll(() => page.locator('.editor-content img').evaluateAll((l) => l.map((i) => i.naturalWidth))).toEqual([10, 20, 30]);
    await expect(page.locator('#value')).toContainText('<p>Text<img');
  });
});

test.describe('1.5.0 review 2: image options changed after mounting', () => {
  test('imageOrigins and imageLimits follow the props', async ({ page }) => {
    await page.evaluate(() => { window.errs = []; window.setImageProps({ imageOrigins: ['https://cdn.example.com'], onImageError: (e) => window.errs.push(e.code) }); });
    await page.evaluate(() => window.setContent('<p>Text</p>'));
    await page.locator('.editor-content p').click();
    await page.keyboard.press('End');
    const tryUrl = async (url) => {
      await page.getByRole('button', { name: 'Image', exact: true }).click();
      const d = page.getByRole('dialog', { name: 'Insert image' });
      await d.getByRole('textbox', { name: 'Image address' }).fill(url);
      await d.getByRole('button', { name: 'Insert' }).click();
    };
    await tryUrl('https://other.example/a.png');
    await expect(page.getByRole('dialog', { name: 'Insert image' }).getByRole('status')).toHaveText('This image address is not allowed.');
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.setImageProps({ onImageError: (e) => window.errs.push(e.code) })); // origins removed
    await page.locator('.editor-content p').click();
    await tryUrl('https://other.example/a.png');
    await expect(page.locator('#value')).toContainText('https://other.example/a.png');
    // A 100-byte file limit set after mounting refuses a normal image.
    await page.evaluate(() => window.setImageProps({ imageLimits: { maxFileSize: 100 }, onImageError: (e) => window.errs.push(e.code) }));
    await page.locator('.editor-content p').click();
    await page.getByRole('button', { name: 'Image', exact: true }).click();
    const buffer = Buffer.from(await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 60; c.height = 60;
      const x = c.getContext('2d'); for (let i = 0; i < 60; i++) { x.fillStyle = `hsl(${i * 6},80%,50%)`; x.fillRect(i, 0, 1, 60); }
      return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r))).arrayBuffer())];
    }));
    expect(buffer.length).toBeGreaterThan(100);
    await page.getByRole('dialog', { name: 'Insert image' }).locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer });
    await expect.poll(() => page.evaluate(() => window.errs)).toEqual(['url', 'file-size']);
  });
});

test.describe('1.5.3 dark theme', () => {
  // The README's dark theme variables (abridged): what a dark-themed app sets.
  const DARK = '--ae-content-bg: #0f172a; --ae-content-color: #e5e7eb; --ae-color-text-muted: #94a3b8; --ae-btn-hover-bg: #334155; --ae-dialog-bg: #1e293b; --ae-dialog-color: #e5e7eb;';

  test('a block quote has no light background of its own; --ae-quote-bg overrides it', async ({ page }) => {
    await page.evaluate(() => window.setContent('<blockquote><p>Quoted</p></blockquote>'));
    const quote = page.locator('.editor-content blockquote');
    await expect(quote).toHaveText('Quoted');
    await page.locator('.editor-wrapper').evaluate((w, css) => w.setAttribute('style', css), DARK);
    // A translucent grey (not the old fixed #f3f4f6), so light text stays readable on a dark background.
    expect(await quote.evaluate((q) => getComputedStyle(q).backgroundColor)).toMatch(/^rgba\(12[78], 12[78], 12[78], 0\.1\)$/); // source is rgba(127,127,127,.1); some minifier versions round it to 128
    expect(await quote.evaluate((q) => getComputedStyle(q).color)).toBe('rgb(148, 163, 184)'); // --ae-color-text-muted
    await page.locator('.editor-wrapper').evaluate((w) => w.style.setProperty('--ae-quote-bg', 'rgb(1, 2, 3)'));
    expect(await quote.evaluate((q) => getComputedStyle(q).backgroundColor)).toBe('rgb(1, 2, 3)');
  });

  test('dialog buttons use --ae-btn-hover-bg on hover, not a fixed light grey', async ({ page }) => {
    await page.locator('.editor-wrapper').evaluate((w, css) => w.setAttribute('style', css), DARK);
    await page.locator('.editor-content p').click();
    await page.getByRole('button', { name: 'Insert Link' }).click();
    const cancel = page.locator('.ae-dialog-btn', { hasText: 'Cancel' });
    await cancel.hover();
    await expect.poll(() => cancel.evaluate((b) => getComputedStyle(b).backgroundColor)).toBe('rgb(51, 65, 85)'); // #334155
  });
});
