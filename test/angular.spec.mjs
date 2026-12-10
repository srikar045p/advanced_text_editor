import { test, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const page_ = path.join(path.dirname(fileURLToPath(import.meta.url)), '.build', 'angular.html');

async function open(page, hash = '') {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + page_ + (hash ? '#' + hash : ''));
  await page.waitForFunction(() => window.ready);
  expect(await page.evaluate(() => window.bootError ?? null)).toBeNull();
  return errors;
}

const reactive = (page) => page.locator('#reactive .editor-content');
const model = (page) => page.locator('#model .editor-content');

test('form value set before the editor exists is shown after init (writeValue ordering)', async ({ page }) => {
  const errors = await open(page);
  await expect(reactive(page)).toHaveText('Initial control value');
  await expect(reactive(page).locator('b')).toHaveText('control');
  expect(errors).toEqual([]); // includes ExpressionChangedAfterItHasBeenChecked
});

test('null form value before init gives an empty editor', async ({ page }) => {
  await open(page, 'value=');
  await expect(reactive(page)).toHaveText('');
});

test('ngModel initial value is applied', async ({ page }) => {
  await open(page);
  await expect(model(page)).toHaveText('From ngModel');
});

test('typing updates the FormControl and ngModel', async ({ page }) => {
  await open(page);
  await reactive(page).click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  expect(await page.evaluate(() => window.ctrl.value)).toBe('<p>Initial <b>control</b> value!</p>');

  await model(page).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' typed');
  await expect(page.locator('#model-value')).toHaveText('<p>From ngModel typed</p>');
});

test('FormControl.setValue after init replaces content (sanitized)', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.ctrl.setValue('<p>Changed</p><script>alert(1)</script>'));
  await expect(reactive(page)).toHaveText('Changed');
  expect(await reactive(page).innerHTML()).not.toContain('script');
});

test('control disabled before init: editor is read-only, re-enabling restores editing', async ({ page }) => {
  await open(page, 'disabled=1');
  const area = reactive(page);
  await expect(area).toHaveAttribute('contenteditable', 'false');
  await expect(page.locator('#reactive .editor-wrapper')).toHaveClass(/ae-disabled/);

  await page.evaluate(() => { window.ctrl.enable(); window.tick(); });
  await expect(area).toHaveAttribute('contenteditable', 'true');
  await area.click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  expect(await page.evaluate(() => window.ctrl.value)).toContain('value!');
});

test('disabling after init blocks toolbar commands', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { window.ctrl.disable(); window.tick(); });
  await expect(reactive(page)).toHaveAttribute('contenteditable', 'false');
  const before = await page.evaluate(() => window.ctrl.value);
  await page.locator('#reactive button[data-ae-title^="Bold"]').dispatchEvent('mousedown');
  expect(await page.evaluate(() => window.ctrl.value)).toBe(before);
});

test('server platform: editor does not initialise and nothing throws', async ({ page }) => {
  const errors = await open(page, 'platform=server');
  await expect(page.locator('#reactive .editor-toolbar')).toBeVisible();
  // No EditorCore attached: the content element is not editable.
  expect(await page.locator('#reactive .editor-content').count()).toBe(0);
  // Form API keeps working without an editor instance.
  await page.evaluate(() => { window.ctrl.setValue('<p>x</p>'); window.ctrl.disable(); window.tick(); });
  expect(errors).toEqual([]);
});

test.describe('1.1.2 regressions', () => {
  const blurArea = (page) => page.locator('#blur .editor-content');

  test("updateOn: 'blur' commits the value only when the editor loses focus", async ({ page }) => {
    await open(page);
    await blurArea(page).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' typed');
    expect(await page.evaluate(() => ({ v: window.blurCtrl.value, t: window.blurCtrl.touched })))
      .toEqual({ v: '<p>Blur</p>', t: false });
    await page.locator('#outside').focus();
    expect(await page.evaluate(() => ({ v: window.blurCtrl.value, t: window.blurCtrl.touched })))
      .toEqual({ v: '<p>Blur typed</p>', t: true });
  });

  test('typing marks the control dirty but not touched until blur', async ({ page }) => {
    await open(page);
    await reactive(page).click();
    await page.keyboard.press('End');
    await page.keyboard.type('!');
    expect(await page.evaluate(() => ({ d: window.ctrl.dirty, t: window.ctrl.touched }))).toEqual({ d: true, t: false });
    await page.locator('#outside').focus();
    expect(await page.evaluate(() => window.ctrl.touched)).toBe(true);
  });

  test('toolbar is keyboard-operable and buttons never submit a form', async ({ page }) => {
    await open(page);
    await reactive(page).click();
    await page.keyboard.press('Control+A');
    await page.locator('#reactive button[data-ae-title^="Italic"]').focus();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => window.ctrl.value)).toContain('<i>');
    expect(await page.evaluate(() => [...document.querySelectorAll('advanced-editor button')].every((b) => b.type === 'button'))).toBe(true);
  });

  test('link dialog wraps the selected text and rejects unsafe URLs', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { window.ctrl.setValue('<p>one two three</p>'); });
    await page.evaluate(() => {
      const t = document.querySelector('#reactive .editor-content p').firstChild;
      const r = document.createRange(); r.setStart(t, 4); r.setEnd(t, 7);
      document.querySelector('#reactive .editor-content').focus(); getSelection().removeAllRanges(); getSelection().addRange(r);
    });
    await page.locator('#reactive button[data-ae-title="Insert Link"]').click();
    const url = page.locator('#reactive .ae-link-dialog input').first();
    await url.fill('javascript:alert(1)');
    await page.locator('#reactive .ae-dialog-btn-primary').click();
    await expect(page.locator('#reactive [role="alert"]')).toContainText('web address');
    await url.fill('https://example.com');
    await page.locator('#reactive .ae-dialog-btn-primary').click();
    expect(await page.evaluate(() => window.ctrl.value)).toBe(
      '<p>one <a href="https://example.com/" target="_blank" rel="noopener noreferrer">two</a> three</p>');
  });

  test('clearing the editor sets the control to "" so Validators.required fails', async ({ page }) => {
    await open(page);
    await reactive(page).click();
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Delete');
    expect(await page.evaluate(() => window.ctrl.value)).toBe('');
  });
});

test.describe('1.1.3', () => {
  test('clicking into the editor and out again keeps the control pristine (touched only)', async ({ page }) => {
    await open(page);
    await reactive(page).click();
    await page.locator('#outside').focus();
    expect(await page.evaluate(() => ({ d: window.ctrl.dirty, t: window.ctrl.touched }))).toEqual({ d: false, t: true });
  });

  test('Close button appears only when (closed) is bound, and emits', async ({ page }) => {
    await open(page);
    await expect(page.locator('#reactive button[data-ae-title="Close Editor"]')).toHaveCount(0);
    await page.locator('#model button[data-ae-title="Close Editor"]').click();
    await expect(page.locator('#closed-count')).toHaveText('1');
  });
});

test.describe('1.1.3 focus scope and link dialog', () => {
  test("updateOn: 'blur': using the toolbar is not leaving the editor", async ({ page }) => {
    await open(page);
    const area = page.locator('#blur .editor-content');
    await area.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' typed');
    // Select the text, then use a toolbar <select> (it takes focus) to make it a heading.
    await page.keyboard.press('Control+A');
    await page.locator('#blur select[data-ae-title="Block format"]').selectOption('h2');
    expect(await page.evaluate(() => ({ v: window.blurCtrl.value, t: window.blurCtrl.touched })))
      .toEqual({ v: '<p>Blur</p>', t: false });
    await page.locator('#outside').focus();
    expect(await page.evaluate(() => ({ v: window.blurCtrl.value, t: window.blurCtrl.touched })))
      .toEqual({ v: '<h2>Blur typed</h2>', t: true });
  });

  test('link dialog: keyboard opens it, focus moves in, Tab stays inside, Escape returns focus', async ({ page }) => {
    await open(page);
    await reactive(page).click();
    const linkBtn = page.locator('#reactive button[data-ae-title="Insert Link"]');
    await linkBtn.focus();
    await page.keyboard.press('Enter');
    const dialog = page.locator('#reactive [role="dialog"][aria-modal="true"]');
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog.getByLabel('Link address')).toBeFocused();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(linkBtn).toBeFocused();
    expect(await page.evaluate(() => window.ctrl.touched)).toBe(false); // never left the editor
  });

  test('text area falls back to the placeholder as its accessible name', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('textbox', { name: 'Blur' })).toBeVisible();
  });
});

test.describe('1.2.1', () => {
  test('disabled control: every toolbar control is really disabled (keyboard too) and an open link dialog closes', async ({ page }) => {
    await open(page);
    await reactive(page).click();
    await page.locator('#reactive button[data-ae-title="Insert Link"]').click();
    await expect(page.locator('#reactive [role="dialog"][aria-modal="true"]')).toHaveCount(1);
    await page.evaluate(() => { window.ctrl.disable(); window.tick(); });
    await expect(page.locator('#reactive [role="dialog"][aria-modal="true"]')).toHaveCount(0);
    const enabledControls = await page.evaluate(() =>
      [...document.querySelectorAll('#reactive .editor-toolbar button, #reactive .editor-toolbar select, #reactive .editor-toolbar input')]
        .filter((el) => !el.disabled).map((el) => el.title || el.type));
    expect(enabledControls).toEqual([]);
    const before = await page.evaluate(() => window.ctrl.value);
    // Keyboard path the review described: Block format dropdown.
    await page.evaluate(() => {
      const sel = document.querySelector('#reactive select[data-ae-title="Block format"]');
      sel.value = 'h1'; sel.dispatchEvent(new Event('change'));
    });
    expect(await page.evaluate(() => window.ctrl.value)).toBe(before);
  });

  test('placeholder changes after creation reach the editor', async ({ page }) => {
    await open(page);
    // Change it the way a zoneless app does: update the value and mark the view for check.
    await page.evaluate(() => { window.app.modelPlaceholder = 'Changed'; window.app.cdr.markForCheck(); });
    await expect(model(page)).toHaveAttribute('data-placeholder', 'Changed');
    await expect(model(page)).toHaveAttribute('aria-label', 'Changed');
  });
});

test.describe('1.3.0 font size field (#8)', () => {
  test('typed size applies to the selection; fontSizes input; disabled form disables the field', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = document.querySelector('#model .editor-content p').firstChild;
      const ed = document.querySelector('#model .editor-content'); ed.focus();
      const r = document.createRange(); r.setStart(t, 5); r.setEnd(t, 12);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
    const field = page.locator('#model input[aria-label="Font size"]');
    await field.fill('22');
    await field.press('Enter');
    await expect(page.locator('#model-value')).toHaveText('<p>From <span style="font-size: 22px;">ngModel</span></p>');
    await expect(field).toHaveValue('22');

    await page.evaluate(() => window.run(() => { window.app.fontSizes = [11, 33]; window.app.cdr.markForCheck(); }));
    await page.locator('#model').getByRole('button', { name: 'Font size list' }).click();
    await expect(page.locator('#model').getByRole('listbox', { name: 'Font size' }).getByRole('option')).toHaveText(['11', '33']);
    await page.keyboard.press('Escape');

    await page.evaluate(() => window.run(() => window.ctrl.disable()));
    await expect(page.locator('#reactive input[aria-label="Font size"]')).toBeDisabled();
    await expect(page.locator('#reactive').getByRole('button', { name: 'Font size list' })).toBeDisabled();
  });
});

test.describe('1.3.0 line height (#9)', () => {
  test('the select sets the line height and is disabled with the form control', async ({ page }) => {
    await open(page);
    await page.locator('#model .editor-content p').click();
    const select = page.locator('#model').getByRole('combobox', { name: 'Line height' });
    await select.selectOption('2');
    await expect(page.locator('#model-value')).toHaveText('<p style="line-height: 2;">From ngModel</p>');
    await expect(select).toHaveValue('2');
    await page.evaluate(() => window.run(() => window.ctrl.disable()));
    await expect(page.locator('#reactive').getByRole('combobox', { name: 'Line height' })).toBeDisabled();
  });
});

test.describe('1.3.0 height limits and resizing (#10)', () => {
  test('bare resizable attribute shows the handle; maxHeight input applies and can change', async ({ page }) => {
    await open(page);
    const area = page.locator('#blur .editor-content');
    const handle = page.locator('#blur').getByRole('separator', { name: 'Resize editor' });
    await expect(handle).toBeVisible();
    await area.evaluate((el) => { el.innerHTML = '<p>line</p>'.repeat(60); });
    await expect.poll(() => area.evaluate((el) => el.getBoundingClientRect().height)).toBe(250);
    await page.evaluate(() => window.run(() => { window.app.blurMax = '120px'; window.app.cdr.markForCheck(); }));
    await expect.poll(() => area.evaluate((el) => el.getBoundingClientRect().height)).toBe(120);
    await page.evaluate(() => window.run(() => window.blurCtrl.disable()));
    await expect(handle).toHaveAttribute('aria-disabled', 'true');
  });
});

test.describe('1.3.0 list split buttons (#11)', () => {
  test('bullet style from the menu; arrows disabled with the form control', async ({ page }) => {
    await open(page);
    await page.locator('#model .editor-content p').click();
    await page.locator('#model').getByRole('button', { name: 'Bullet list styles' }).click();
    await page.locator('#model').getByRole('menuitemradio', { name: 'Circle' }).click();
    await expect(page.locator('#model-value')).toHaveText('<ul style="list-style-type: circle;"><li>From ngModel</li></ul>');
    await page.evaluate(() => window.run(() => window.ctrl.disable()));
    await expect(page.locator('#reactive').getByRole('button', { name: 'Numbered list styles' })).toBeDisabled();
    await expect(page.locator('#reactive').getByRole('button', { name: 'Bullet list styles' })).toBeDisabled();
  });
});

test.describe('1.3.0 tooltips (#12)', () => {
  test('on by default (names + descriptions); [tooltips]="false" keeps titles', async ({ page }) => {
    await open(page);
    const bold = page.locator('#model').getByRole('button', { name: 'Bold', exact: true });
    await expect(bold).toHaveAccessibleDescription('Ctrl+B');
    await page.evaluate(() => window.run(() => { window.app.tooltips = false; window.app.cdr.markForCheck(); }));
    await expect(page.locator('#model button[title="Bold (Ctrl+B)"]')).toHaveCount(1);
    await expect(page.locator('#model .ae-tooltip')).toHaveCount(0);
  });
});

test.describe('1.4.0 colour panel (#13)', () => {
  test('applies from the panel; disabled with the form control', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = document.querySelector('#model .editor-content p').firstChild;
      document.querySelector('#model .editor-content').focus();
      const r = document.createRange(); r.setStart(t, 5); r.setEnd(t, 12);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
    await page.locator('#model').getByRole('button', { name: 'Highlight colour' }).click();
    await page.locator('#model').getByRole('dialog', { name: 'Highlight colour' }).getByRole('button', { name: 'Light yellow 3' }).click();
    await expect(page.locator('#model-value')).toContainText('ngModel</span>');
    await expect(page.locator('#model-value')).toContainText('background-color');
    await page.evaluate(() => window.run(() => window.ctrl.disable()));
    await expect(page.locator('#reactive').getByRole('button', { name: 'Text colour' })).toBeDisabled();
  });
});

test.describe('1.4.0 horizontal line options (#14)', () => {
  test('insert a styled line from the panel; disabled with the form control', async ({ page }) => {
    await open(page);
    await page.locator('#model .editor-content p').click();
    await page.keyboard.press('End');
    await page.locator('#model').getByRole('button', { name: 'Horizontal line options' }).click();
    const panel = page.locator('#model').getByRole('dialog', { name: 'Insert horizontal line' });
    await panel.getByRole('button', { name: '75%' }).click();
    await panel.getByRole('button', { name: 'Insert line' }).click();
    await expect(page.locator('#model-value')).toContainText('<hr style="width: 75%; margin-left: auto; margin-right: auto;">');
    await page.evaluate(() => window.run(() => window.ctrl.disable()));
    await expect(page.locator('#reactive').getByRole('button', { name: 'Horizontal line options' })).toBeDisabled();
  });
});

test.describe('1.4.0 preview when closed (#15)', () => {
  const sec = (page) => page.locator('#preview');
  test('bare previewOnClose: close shows the preview, (opened) on reopen; writeValue updates it; disabled = read-only', async ({ page }) => {
    await open(page);
    await sec(page).getByRole('button', { name: 'Close Editor' }).click();
    const preview = sec(page).getByRole('region', { name: 'Preview' });
    await expect(preview).toBeVisible();
    await expect(preview.getByRole('link', { name: 'link' })).toBeVisible();
    await expect(sec(page).locator('.editor-toolbar')).toBeHidden();
    await page.evaluate(() => window.run(() => window.previewCtrl.setValue('<p>Updated <b>text</b></p>')));
    await expect(preview.locator('b')).toHaveText('text');
    await page.evaluate(() => window.run(() => window.previewCtrl.disable()));
    await preview.click();
    await expect(preview).toBeVisible(); // read-only while disabled
    await expect(sec(page).getByRole('button', { name: 'Edit' })).toBeDisabled();
    await page.evaluate(() => window.run(() => window.previewCtrl.enable()));
    await sec(page).getByRole('button', { name: 'Edit' }).click();
    await expect(sec(page).locator('.editor-toolbar')).toBeVisible();
    expect(await page.evaluate(() => window.app.previewEvents)).toEqual(['close', 'open']);
  });
});

test.describe('1.5.0 table UI (#31)', () => {
  test('insert from the picker, add a column from the toolbar; disabled with the form control', async ({ page }) => {
    await open(page);
    await page.locator('#model .editor-content p').click();
    await page.keyboard.press('End');
    await page.locator('#model').getByRole('button', { name: 'Table', exact: true }).click();
    await page.locator('#model .ae-table-picker-cell[data-r="2"][data-c="2"]').click();
    await expect(page.locator('#model-value')).toContainText('<thead><tr><th ');
    await page.locator('#model').getByRole('group', { name: 'Table cells' }).getByRole('button', { name: 'Insert column right' }).click();
    expect(await page.locator('#model .editor-content tr').first().locator('th').count()).toBe(3);
    await page.evaluate(() => window.run(() => window.ctrl.disable()));
    await expect(page.locator('#reactive').getByRole('button', { name: 'Table', exact: true })).toBeDisabled();
  });
});

test.describe('1.5.0 image UI (#32)', () => {
  test('add an image file, set its width; disabled with the form control', async ({ page }) => {
    await open(page);
    const buffer = Buffer.from(await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 30; c.height = 20; c.getContext('2d').fillRect(0, 0, 30, 20);
      return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r))).arrayBuffer())];
    }));
    await page.locator('#model .editor-content p').click();
    await page.keyboard.press('End');
    await page.locator('#model').getByRole('button', { name: 'Image', exact: true }).click();
    await page.locator('#model .ae-image-panel input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer });
    await expect(page.locator('#model-value')).toContainText('<img src="data:image/png;base64,');
    await page.locator('#model').getByRole('toolbar', { name: 'Image options' }).getByRole('button', { name: 'Width 25%' }).click();
    await expect(page.locator('#model-value')).toContainText('style="width: 25%;"');
    await page.evaluate(() => window.run(() => window.ctrl.disable()));
    await expect(page.locator('#reactive').getByRole('button', { name: 'Image', exact: true })).toBeDisabled();
  });
});

test.describe('1.5.3 one shared core (#39)', () => {
  test('imageError emits an instance of the ImageError exported from the package root', async ({ page }) => {
    await open(page);
    await page.locator('#model .editor-content p').click();
    await page.locator('#model').getByRole('button', { name: 'Image', exact: true }).click();
    await page.locator('#model .ae-image-panel input[type=file]').setInputFiles({ name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
    await expect.poll(() => page.evaluate(() => window.app.imageErrors.length)).toBe(1);
    expect(await page.evaluate(() => [window.app.imageErrors[0].code, window.app.imageErrors[0] instanceof window.RootImageError])).toEqual(['type', true]);
  });
});

test.describe('1.5.0 maxLength (#17)', () => {
  test('a value over the limit makes the control invalid; typing is refused; deleting makes it valid', async ({ page }) => {
    await open(page);
    const errors = () => page.evaluate(() => JSON.stringify(window.limitCtrl.errors));
    await expect.poll(errors).toBe('{"maxlength":{"requiredLength":10,"actualLength":12}}');
    const sec = page.locator('#limit');
    await expect(sec.locator('.ae-status-bar')).toContainText('Characters: 12 / 10');
    await expect(sec.locator('.ae-status-bar')).not.toContainText('Words');
    await sec.locator('.editor-content p').click();
    await page.keyboard.press('End');
    await page.keyboard.type('x');
    await expect(sec.getByRole('status')).toHaveText('Character limit reached (10).');
    expect(await page.evaluate(() => window.app.limitHits)).toEqual(['maxLength']);
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await expect.poll(errors).toBe('null');
    await expect(sec.locator('.ae-status-bar')).toContainText('Characters: 10 / 10');
  });
});

test.describe('1.5.0 fullscreen (#18)', () => {
  test('the button fills the window; Escape leaves; the event reports both', async ({ page }) => {
    await open(page);
    const sec = page.locator('#limit');
    expect(await page.locator('#model').getByRole('button', { name: 'Fullscreen' }).count()).toBe(0); // opt-in
    await sec.getByRole('button', { name: 'Fullscreen' }).click();
    const box = await sec.locator('.editor-wrapper').boundingBox();
    expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, 1280, 720]);
    await sec.locator('.editor-content').click();
    await page.keyboard.press('Escape');
    await expect(sec.getByRole('button', { name: 'Fullscreen' })).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => window.app.fullscreenEvents)).toEqual([true, false]);
  });
});

test.describe('1.5.0 review: fullscreen with two editors', () => {
  test('each editor enters and leaves on its own; page scroll comes back only when none is fullscreen, also when one is destroyed', async ({ page }) => {
    await open(page);
    const overflow = () => page.evaluate(() => document.documentElement.style.overflow);
    const a = page.locator('#limit').getByRole('button', { name: /Fullscreen/ });
    const b = page.locator('#fs-temp').getByRole('button', { name: /Fullscreen/ });
    await a.click();
    await page.locator('#limit').getByRole('button', { name: 'Exit fullscreen' }).click(); // a in and out
    expect(await overflow()).toBe('');
    await a.click();
    await page.evaluate(() => document.querySelector('#fs-temp .ae-fullscreen-host button').click()); // b on too (a covers it)
    await expect(page.locator('#fs-temp .editor-wrapper')).toHaveClass(/ae-fullscreen/);
    await expect(page.locator('#limit .editor-wrapper')).toHaveClass(/ae-fullscreen/);
    expect(await overflow()).toBe('hidden');
    // Destroying b (while fullscreen) leaves a fullscreen and the page still locked.
    await page.evaluate(() => window.run(() => { window.app.showTempEditor = false; window.app.cdr.markForCheck(); }));
    await expect(page.locator('#fs-temp')).toHaveCount(0);
    expect(await overflow()).toBe('hidden');
    await expect(page.locator('#limit .editor-wrapper')).toHaveClass(/ae-fullscreen/);
    await page.locator('#limit').getByRole('button', { name: 'Exit fullscreen' }).click();
    expect(await overflow()).toBe('');
    expect(await b.count()).toBe(0);
  });
});
