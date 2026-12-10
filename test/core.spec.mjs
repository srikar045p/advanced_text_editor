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
/** Firefox hides the data of script-made paste events: paste tests skip there (drop tests still run). */
const skipWithoutSyntheticPaste = async (page) => test.skip(!(await page.evaluate(() => {
  let seen = '';
  const t = document.createElement('div');
  t.addEventListener('paste', (e) => { seen = e.clipboardData ? e.clipboardData.getData('text/plain') : ''; });
  const dt = new DataTransfer(); dt.setData('text/plain', 'probe');
  t.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt }));
  return seen === 'probe';
})), 'this browser hides clipboard data of script-made paste events');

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

test.describe('links: only safe URLs are ever written into the editor (1.1.2)', () => {
  const cases = [
    ['javascript:alert(1)', null],
    ['JavaScript:alert(1)', null],
    ['java\nscript:alert(1)', null],
    [' \tjavascript:alert(1)', null],
    ['data:text/html,<script>alert(1)</script>', null],
    ['vbscript:msgbox(1)', null],
    ['file:///etc/passwd', null],
    ['not a url', null],
    ['', null],
    ['https://example.com/a?b=1#c', 'https://example.com/a?b=1#c'],
    ['  http://example.com  ', 'http://example.com/'],
    ['www.example.com', 'https://www.example.com/'],
    ['example.com/docs', 'https://example.com/docs'],
    ['//cdn.example.com/x', 'https://cdn.example.com/x'],
    ['mailto:a@example.com', 'mailto:a@example.com'],
    ['tel:+911234567890', 'tel:+911234567890'],
    ['#section', '#section'],
    ['/relative/path', '/relative/path'],
    ['./page.html', './page.html'],
    ['../up/page.html', '../up/page.html'],
    ['/docs/my page', '/docs/my%20page'],
    ['https://example.com/my page', 'https://example.com/my%20page'],
    ['example.com/my page', 'https://example.com/my%20page'],
    ['https://exa\nmple.com/', 'https://example.com/'],
    ['localhost:3000/x', 'https://localhost:3000/x'],
    ['example.com:8080', 'https://example.com:8080/'],
    ['sub.example.com:8443/path?q=1', 'https://sub.example.com:8443/path?q=1'],
    ['mailto:123', 'mailto:123'],      // a scheme, not host:port (no dot, not localhost)
    ['custom:123', null],              // unknown scheme stays rejected
    ['localhost', 'https://localhost/'],
    ['www.example .com', null],
  ];
  test('normalizeUrl allow-list', async ({ page }) => {
    const out = await page.evaluate((c) => c.map(([u]) => window.EditorCore.normalizeUrl(u)), cases);
    expect(out).toEqual(cases.map(([, want]) => want));
  });

  for (const [label, prep] of [
    ['wrapping a selection (createLink path)', () => {
      const t = document.querySelector('#ed p').firstChild; document.getElementById('ed').focus();
      const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 4); getSelection().removeAllRanges(); getSelection().addRange(r);
    }],
    ['inserting new link text (insertNode path)', () => window.caretIn('#ed p', 2)],
  ]) {
    test(`rejects javascript: when ${label}: returns false, live DOM unchanged`, async ({ page }) => {
      await make(page, '<p>link here</p>');
      await page.evaluate(prep);
      const ok = await page.evaluate(() => window.editor.insertLink('javascript:alert(1)', 'x'));
      expect(ok).toBe(false);
      expect(await html(page)).toBe('<p>link here</p>');
      expect(await page.evaluate(() => document.querySelectorAll('#ed a').length)).toBe(0);
    });
  }

  test('bare domain becomes an absolute https link, and saved HTML keeps target/rel', async ({ page }) => {
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    expect(await page.evaluate(() => window.editor.insertLink('www.example.com', 'site'))).toBe(true);
    const saved = await page.evaluate(() => window.editor.getHTML());
    expect(saved).toContain('href="https://www.example.com/"');
    expect(saved).toContain('target="_blank"');
    expect(saved).toContain('rel="noopener noreferrer"');
  });

  test('target="_blank" from loaded content always gets rel="noopener noreferrer"', async ({ page }) => {
    await make(page, '<p><a href="https://example.com" target="_top" rel="opener">x</a></p>');
    const saved = await page.evaluate(() => window.editor.getHTML());
    expect(saved).toContain('target="_blank"');
    expect(saved).toContain('rel="noopener noreferrer"');
  });

  test('our DOMPurify hook does not leak into the app\'s own DOMPurify', async ({ page }) => {
    // The package does not bundle DOMPurify, so the fixture shares the app's module. The app's
    // default instance must still strip target (DOMPurify's default): our hook/config are private.
    await make(page, '<p>x</p>');
    const leaked = await page.evaluate(async () => {
      window.editor.getHTML(); // make sure our private instance (and its hook) exists
      return window.__appDOMPurify.sanitize('<a href="https://a.b" target="_blank">x</a>').includes('target');
    });
    expect(leaked).toBe(false);
  });
});

test.describe('mixed nested lists (1.1.2)', () => {
  test('numbered style on a bullet list nested in a numbered list converts the inner list only', async ({ page }) => {
    await make(page, '<ol><li>Outer item<ul><li>Nested bullet</li></ul></li><li>Second</li></ol>');
    await caret(page, '#ed ul li');
    await exec(page, 'insertOrderedList', 'a');
    const shape = await page.evaluate(() => ({
      ul: document.querySelectorAll('#ed ul').length,
      outerType: document.querySelector('#ed > ol').getAttribute('type'),
      innerType: document.querySelector('#ed ol ol')?.getAttribute('type'),
      innerText: document.querySelector('#ed ol ol li')?.textContent,
      outerItems: document.querySelectorAll('#ed > ol > li').length,
    }));
    expect(shape).toEqual({ ul: 0, outerType: null, innerType: 'a', innerText: 'Nested bullet', outerItems: 2 });
  });

  test('numbered list nested in a bullet list: only the inner numbered list is restyled', async ({ page }) => {
    await make(page, '<ul><li>Outer<ol><li>Inner</li></ol></li></ul>');
    await caret(page, '#ed ol li');
    await exec(page, 'insertOrderedList', 'i');
    expect(await html(page)).toBe('<ul><li>Outer<ol type="i"><li>Inner</li></ol></li></ul>');
  });
});

test.describe('keyboard and empty state (1.1.2)', () => {
  test('Tab outside a list moves focus out of the editor and does not change content', async ({ page }) => {
    await make(page, '<p>text</p>');
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<button id="next">next</button>'));
    await page.locator('#ed').click();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement.id)).toBe('next');
    expect(await html(page)).toBe('<p>text</p>');
  });

  test('Tab inside a list item still indents it', async ({ page }) => {
    await make(page, '<ul><li>one</li><li>two</li></ul>');
    await caret(page, '#ed li:nth-child(2)', 1);
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.querySelectorAll('#ed ul ul').length)).toBe(1);
    expect(await page.evaluate(() => document.activeElement.id)).toBe('ed');
  });

  test('clearing all content gives "" and brings the placeholder back', async ({ page }) => {
    await page.evaluate(() => {
      document.getElementById('root').innerHTML = '<div id="ed"></div>';
      window.changes = [];
      window.editor = new window.EditorCore(document.getElementById('ed'), {
        placeholder: 'Type here', onChange: (h) => window.changes.push(h),
      });
    });
    await page.locator('#ed').click();
    await page.keyboard.type('abc');
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Delete');
    expect(await page.evaluate(() => window.changes.at(-1))).toBe('');
    expect(await page.evaluate(() => window.editor.getHTML())).toBe('');
    // Placeholder is shown: .ae-empty is set and ::before has content. (Firefox reports the
    // unresolved "attr(data-placeholder)" from getComputedStyle, Chrome the resolved text.)
    await expect(page.locator('#ed')).toHaveClass(/ae-empty/);
    expect(['"Type here"', 'attr(data-placeholder)']).toContain(
      await page.locator('#ed').evaluate((el) => getComputedStyle(el, '::before').content));
  });

  test('content area is exposed as a labelled multi-line textbox', async ({ page }) => {
    await page.evaluate(() => {
      document.getElementById('root').innerHTML = '<div id="ed"></div>';
      window.editor = new window.EditorCore(document.getElementById('ed'), { placeholder: 'Notes' });
    });
    await expect(page.getByRole('textbox', { name: 'Notes' })).toHaveAttribute('aria-multiline', 'true');
  });
});

test.describe('engine list-markup repair (1.1.3)', () => {
  test('list nested in <p>, style-only spans and trailing <br> (WebKit output) are repaired, caret kept', async ({ page }) => {
    await make(page, '<p>before</p>');
    // Build what WebKit produces; the HTML parser can't create <p><ol>, so use DOM APIs.
    await page.evaluate(() => {
      const ed = document.getElementById('ed');
      const p = document.createElement('p');
      const ol = document.createElement('ol');
      const li = document.createElement('li');
      const span = document.createElement('span');
      span.setAttribute('style', 'font-family: var(--ae-content-font-family); font-size: var(--ae-content-font-size);');
      span.textContent = 'one';
      li.append(span, document.createElement('br'));
      ol.append(li);
      p.append(ol);
      ed.append(p);
      window.caretIn('#ed li', 2);
    });
    await exec(page, 'insertOrderedList', 'a'); // caret is already in an <ol>: restyle + repair
    expect(await html(page)).toBe('<p>before</p><ol type="a"><li>one</li></ol>');
    const caret = await page.evaluate(() => {
      const s = getSelection(); return [s.anchorNode.textContent, s.anchorOffset, s.anchorNode.parentElement.nodeName];
    });
    expect(caret).toEqual(['one', 2, 'LI']);
  });

  test('text around the list inside the same <p> is kept in order', async ({ page }) => {
    await make(page, '<p>x</p>');
    await page.evaluate(() => {
      const ed = document.getElementById('ed'); ed.innerHTML = '';
      const p = document.createElement('p');
      const ol = document.createElement('ol'); ol.innerHTML = '<li>item</li>';
      p.append('head ', ol, ' tail');
      ed.append(p);
      window.caretIn('#ed li', 1);
    });
    await exec(page, 'insertOrderedList', 'i');
    expect(await html(page)).toBe('<p>head </p><ol type="i"><li>item</li></ol><p> tail</p>');
  });

  test('spans with real user styles are not unwrapped', async ({ page }) => {
    await make(page, '<ol><li><span style="color: red;">red</span> text</li></ol>');
    await caret(page, '#ed li span');
    await exec(page, 'insertOrderedList', 'A');
    expect(await html(page)).toBe('<ol type="A"><li><span style="color: red;">red</span> text</li></ol>');
  });
});

test.describe('change events (1.1.3)', () => {
  test('focus + blur without editing reports no change', async ({ page }) => {
    await make(page, '<p>text</p>');
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<button id="out">out</button>'));
    await page.locator('#ed').click();
    await page.locator('#out').click();
    expect(await page.evaluate(() => window.changes)).toEqual([]);
  });

  test('a command that changes nothing (bold on a collapsed caret) reports no change', async ({ page }) => {
    await make(page, '<p>text</p>');
    await caret(page, '#ed p', 2);
    await exec(page, 'bold');
    expect(await page.evaluate(() => window.changes)).toEqual([]);
  });

  test('a real edit is reported once, and repeating the same value is not re-reported', async ({ page }) => {
    await make(page, '<p>text</p>');
    await page.locator('#ed').click();
    await page.keyboard.press('End');
    await page.keyboard.type('!');
    await page.evaluate(() => document.getElementById('ed').blur());
    expect(await page.evaluate(() => window.changes)).toEqual(['<p>text!</p>']);
  });
});

test.describe('execCmd is safe for any caller (1.1.3)', () => {
  test('insertHTML is sanitized before it reaches the live editor', async ({ page }) => {
    await make(page, '<p>abc</p>');
    await caret(page, '#ed p', 1);
    const ok = await exec(page, 'insertHTML', '<img src="invalid" onerror="window.pwned=1"><a href="javascript:window.pwned=2">x</a><b>bold</b>');
    await page.waitForTimeout(300); // give a broken image time to fire onerror
    expect(ok).toBe(true);
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    const live = await html(page);
    expect(live).not.toMatch(/onerror|javascript:|--ae-/);
    expect(await page.evaluate(() => document.querySelector('#ed b')?.textContent)).toBe('bold');
  });

  test('createLink goes through the same URL rules as insertLink', async ({ page }) => {
    await make(page, '<p>link me</p>');
    await page.evaluate(() => {
      const t = document.querySelector('#ed p').firstChild; document.getElementById('ed').focus();
      const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 4); getSelection().removeAllRanges(); getSelection().addRange(r);
    });
    expect(await exec(page, 'createLink', 'javascript:alert(1)')).toBe(false);
    expect(await page.evaluate(() => document.querySelectorAll('#ed a').length)).toBe(0);
    expect(await exec(page, 'createLink', 'example.com')).toBe(true);
    expect(await page.evaluate(() => document.querySelector('#ed a').getAttribute('href'))).toBe('https://example.com/');
  });

  test('insertImage only accepts http(s) and raster data: images', async ({ page }) => {
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    expect(await exec(page, 'insertImage', 'javascript:alert(1)')).toBe(false);
    expect(await exec(page, 'insertImage', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false);
    expect(await exec(page, 'insertImage', 'https://example.com/a.png')).toBe(true);
    expect(await page.evaluate(() => document.querySelectorAll('#ed img').length)).toBe(1);
  });

  test('unsupported commands are refused; every toolbar command is accepted', async ({ page }) => {
    await make(page, '<p>text</p>');
    await caret(page, '#ed p', 1);
    expect(await exec(page, 'contentReadOnly', 'true')).toBe(false);
    expect(await exec(page, 'madeUpCommand')).toBe(false);
    const toolbar = ['bold', 'italic', 'underline', 'strikethrough', 'subscript', 'superscript', 'foreColor', 'hiliteColor',
      'fontName', 'fontSize', 'formatBlock', 'removeFormat', 'insertOrderedList', 'insertUnorderedList', 'indent', 'outdent',
      'justifyLeft', 'justifyCenter', 'justifyRight', 'justifyFull', 'insertHorizontalRule', 'unlink', 'undo', 'redo'];
    const values = { foreColor: '#ff0000', hiliteColor: '#ffff00', fontName: 'Georgia', fontSize: '3', formatBlock: 'h2' };
    const results = await page.evaluate(([cmds, vals]) => cmds.map((c) => window.editor.execCmd(c, vals[c])), [toolbar, values]);
    expect(results.every(Boolean)).toBe(true);
  });
});

test.describe('accessible name (1.1.3)', () => {
  test('a core editor without placeholder still has a name', async ({ page }) => {
    await page.evaluate(() => {
      document.getElementById('root').innerHTML = '<div id="ed"></div>';
      window.editor = new window.EditorCore(document.getElementById('ed'));
    });
    await expect(page.getByRole('textbox', { name: 'Rich text editor' })).toBeVisible();
  });

  test('ariaLabel option wins over the placeholder', async ({ page }) => {
    await page.evaluate(() => {
      document.getElementById('root').innerHTML = '<div id="ed"></div>';
      window.editor = new window.EditorCore(document.getElementById('ed'), { placeholder: 'Type…', ariaLabel: 'Release notes' });
    });
    await expect(page.getByRole('textbox', { name: 'Release notes' })).toBeVisible();
  });
});

test.describe('engine style leakage (1.1.3)', () => {
  test('editor CSS variables copied onto content never reach the saved HTML or stay in the editor', async ({ page }) => {
    // What WebKit produces after insertHTML / typing next to styled content.
    const webkitLike = '<p>a<b style="font-family: var(--ae-content-font-family);">bold</b>'
      + '<span style="font-family: var(--ae-content-font-family); font-size: var(--ae-content-font-size);">bc</span>'
      + '<span style="color: red; font-size: var(--ae-content-font-size);">red</span></p>';
    await make(page, '<p>x</p>');
    const saved = await page.evaluate((h) => { window.editor.setHTML(h); return window.editor.getHTML(); }, webkitLike);
    expect(saved).toBe('<p>a<b>bold</b>bc<span style="color: red;">red</span></p>');
    // And inside the live editor after a command:
    await page.evaluate((h) => { document.getElementById('ed').innerHTML = h; window.caretIn('#ed p', 0); }, webkitLike);
    await exec(page, 'removeFormat');
    expect(await html(page)).not.toContain('--ae-');
  });
});

test.describe('1.2.1: browser style artifacts', () => {
  test('subscript → list → back leaves no hidden subscript/size spans, and a heading gets its real size', async ({ page }) => {
    await make(page, '<p>abc</p>');
    await page.evaluate(() => {
      const t = document.querySelector('#ed p').firstChild; document.getElementById('ed').focus();
      const r = document.createRange(); r.selectNodeContents(t); getSelection().removeAllRanges(); getSelection().addRange(r);
      for (const c of ['subscript', 'insertUnorderedList', 'subscript', 'insertUnorderedList']) window.editor.execCmd(c);
      window.editor.execCmd('formatBlock', 'h2');
    });
    expect(await html(page)).toBe('<h2>abc</h2>');
  });

  test('a leftover vertical-align span is removed when the user works on it (toolbar says "not subscript")', async ({ page }) => {
    await make(page, '<ul><li><span style="vertical-align: sub;">low</span></li></ul>');
    await caret(page, '#ed span', 1);
    await exec(page, 'italic'); // any command touching it
    expect(await html(page)).not.toContain('vertical-align');
  });

  test('pasted font sizes are kept by ordinary commands, reset by a block format or a font size choice', async ({ page }) => {
    await make(page, '<p><span style="font-size: 20px;">big</span> text</p>');
    await page.evaluate(() => {
      const t = document.querySelector('#ed span').firstChild; document.getElementById('ed').focus();
      const r = document.createRange(); r.selectNodeContents(t); getSelection().removeAllRanges(); getSelection().addRange(r);
    });
    await exec(page, 'bold');
    expect(await html(page)).toContain('font-size: 20px');
    await exec(page, 'formatBlock', 'h3');
    expect(await html(page)).not.toContain('font-size');
    expect(await page.evaluate(() => document.querySelector('#ed h3').textContent)).toBe('big text');
  });

  test('choosing a font size overrides a nested span size', async ({ page }) => {
    await make(page, '<p><span style="font-size: 12.5px;">small</span></p>');
    await page.evaluate(() => {
      const t = document.querySelector('#ed span').firstChild; document.getElementById('ed').focus();
      const r = document.createRange(); r.selectNodeContents(t); getSelection().removeAllRanges(); getSelection().addRange(r);
    });
    await exec(page, 'fontSize', '5');
    const out = await html(page);
    expect(out).not.toContain('12.5px');
    expect(out).toContain('size="5"');
  });
});

test.describe('1.2.1: toolbar state', () => {
  const state = (page) => page.evaluate(() => window.editor.checkSelectionState());

  test('a link is not reported as underlined; real underline is', async ({ page }) => {
    await make(page, '<p><a href="https://x.com">link</a> <u>under</u></p>');
    await caret(page, '#ed a', 2);
    expect((await state(page)).underline).toBe(false);
    await caret(page, '#ed u', 2);
    expect((await state(page)).underline).toBe(true);
  });

  test('font, size, colours and list style at the caret are reported', async ({ page }) => {
    await make(page, '<p><font face="Georgia" size="5" color="#ff0000"><span style="background-color: rgb(255, 255, 0);">x</span></font></p><ol type="a"><li>item</li></ol><p>plain</p>');
    await caret(page, '#ed span', 0);
    // <font size="5"> is x-large: 24px; the size is reported in px since 1.3.0.
    expect(await state(page)).toMatchObject({ fontName: 'georgia', fontSize: '24', foreColor: '#ff0000', backColor: '#ffff00', listType: null });
    await caret(page, '#ed li', 1);
    expect((await state(page)).listType).toBe('a');
    await caret(page, '#ed p:last-of-type', 1);
    const plain = await page.evaluate(() => String(parseFloat(getComputedStyle(document.querySelector('#ed p:last-of-type')).fontSize)));
    expect(await state(page)).toMatchObject({ backColor: null, listType: null, fontSize: plain });
  });

  test('undo / redo availability is reported', async ({ page }) => {
    await make(page, '<p>text</p>');
    await page.locator('#ed').click();
    await page.keyboard.press('End');
    expect(await state(page)).toMatchObject({ canUndo: false, canRedo: false });
    await page.keyboard.type('!');
    expect((await state(page)).canUndo).toBe(true);
    await exec(page, 'undo');
    expect(await state(page)).toMatchObject({ canRedo: true });
  });
});

test.describe('1.2.1: lists, links, live options', () => {
  test('indenting a numbered list item numbers the levels 1 → a → i', async ({ page }) => {
    await make(page, '<ol><li>one</li><li>two</li><li>three</li></ol>');
    await caret(page, '#ed li:nth-child(2)', 1);
    await page.keyboard.press('Tab');
    await page.evaluate(() => {
      const li = [...document.querySelectorAll('#ed li')].find((l) => l.textContent === 'three');
      const r = document.createRange(); r.setStart(li.firstChild, 1); r.collapse(true);
      getSelection().removeAllRanges(); getSelection().addRange(r);
    });
    await page.keyboard.press('Tab'); // joins "two" at level 2
    await page.keyboard.press('Tab'); // level 3
    const types = await page.evaluate(() => [...document.querySelectorAll('#ed ol')].map((o) => o.getAttribute('type')));
    expect(types).toEqual([null, 'a', 'i']);
  });

  test('a list style the user picked is kept when indenting', async ({ page }) => {
    await make(page, '<ol><li>one</li><li>two</li></ol>');
    await caret(page, '#ed li:nth-child(2)', 1);
    await page.keyboard.press('Tab');
    await exec(page, 'insertOrderedList', 'I');
    await page.keyboard.press('Shift+Tab');
    await caret(page, '#ed li:nth-child(2)', 1);
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.querySelectorAll('#ed ol').length)).toBe(2);
  });

  test('link dialog context: selected text, or the link under the caret', async ({ page }) => {
    await make(page, '<p>one two <a href="https://old.example/">old</a></p>');
    await page.evaluate(() => {
      const t = document.querySelector('#ed p').firstChild; document.getElementById('ed').focus();
      const r = document.createRange(); r.setStart(t, 4); r.setEnd(t, 7); getSelection().removeAllRanges(); getSelection().addRange(r);
    });
    expect(await page.evaluate(() => window.editor.getLinkContext())).toEqual({ text: 'two', href: null });
    await caret(page, '#ed a', 1);
    expect(await page.evaluate(() => window.editor.getLinkContext())).toEqual({ text: 'old', href: 'https://old.example/' });
  });

  test('editing the display text replaces the selected text; editing a link updates it in place', async ({ page }) => {
    await make(page, '<p>one two three</p>');
    await page.evaluate(() => {
      const t = document.querySelector('#ed p').firstChild; document.getElementById('ed').focus();
      const r = document.createRange(); r.setStart(t, 4); r.setEnd(t, 7); getSelection().removeAllRanges(); getSelection().addRange(r);
    });
    await page.evaluate(() => window.editor.insertLink('example.com', 'TWO'));
    expect(await page.evaluate(() => window.editor.getHTML()))
      .toBe('<p>one <a href="https://example.com/" target="_blank" rel="noopener noreferrer">TWO</a> three</p>');
    await page.keyboard.type('X'); // caret stays right after the link
    expect(await page.evaluate(() => document.querySelector('#ed p').textContent)).toBe('one TWOX three');
    await caret(page, '#ed a', 1);
    await page.evaluate(() => window.editor.insertLink('https://new.example/', 'New'));
    expect(await page.evaluate(() => [document.querySelectorAll('#ed a').length, document.querySelector('#ed a').outerHTML]))
      .toEqual([1, '<a href="https://new.example/" target="_blank" rel="noopener noreferrer">New</a>']);
  });

  test('placeholder and aria-label can change after creation', async ({ page }) => {
    await page.evaluate(() => {
      document.getElementById('root').innerHTML = '<div id="ed"></div>';
      window.editor = new window.EditorCore(document.getElementById('ed'), { placeholder: 'First' });
      window.editor.setPlaceholder('Second');
    });
    await expect(page.getByRole('textbox', { name: 'Second' })).toHaveAttribute('data-placeholder', 'Second');
    await page.evaluate(() => { window.editor.setAriaLabel('Notes'); window.editor.setPlaceholder('Third'); });
    await expect(page.getByRole('textbox', { name: 'Notes' })).toHaveAttribute('data-placeholder', 'Third');
  });
});

test.describe('1.2.1: WebKit markup on link insertion', () => {
  test('empty / invalid style attributes are dropped from saved HTML', async ({ page }) => {
    await make(page, '<p><a href="https://example.com/" style="background-color:;">x</a> <span style="">y</span></p>');
    expect(await page.evaluate(() => window.editor.getHTML())).toBe('<p><a href="https://example.com/">x</a> y</p>');
  });
});

test('1.2.1: saved HTML has a normal space next to links, even if the live editor kept &nbsp; (WebKit)', async ({ page }) => {
  await make(page, '<p>x</p>');
  await page.evaluate(() => {
    const p = document.querySelector('#ed p'); p.textContent = '';
    p.append('alpha\u00a0', Object.assign(document.createElement('a'), { href: 'https://example.com/', textContent: 'LINK' }), '\u00a0', 'beta');
  });
  expect(await page.evaluate(() => window.editor.getHTML())).toBe('<p>alpha <a href="https://example.com/">LINK</a> beta</p>');
  // A deliberate non-breaking space elsewhere is kept.
  await make(page, '<p>10&nbsp;km</p>');
  expect(await page.evaluate(() => window.editor.getHTML())).toBe('<p>10&nbsp;km</p>');
});

test.describe('1.2.2: editor-managed undo history (#4)', () => {
  const sel = (page, from, to, q = '#ed p') => page.evaluate(([a, b, s]) => {
    const t = document.querySelector(s).firstChild; document.getElementById('ed').focus();
    const r = document.createRange(); r.setStart(t, a); r.setEnd(t, b); getSelection().removeAllRanges(); getSelection().addRange(r);
  }, [from, to, q]);

  test('undo after making a styled list restores the paragraph (1.2.1 deleted the text)', async ({ page }) => {
    await make(page, '<p>one</p>');
    await caret(page, '#ed p', 1);
    await exec(page, 'insertOrderedList', 'a');
    expect(await html(page)).toBe('<ol type="a"><li>one</li></ol>');
    await exec(page, 'undo');
    expect(await html(page)).toBe('<p>one</p>');
    await exec(page, 'redo');
    expect(await html(page)).toBe('<ol type="a"><li>one</li></ol>');
  });

  test('changing a list style and editing a link are undoable', async ({ page }) => {
    await make(page, '<ol><li>x</li></ol><p><a href="https://a.example/">a</a></p>');
    await caret(page, '#ed li', 0);
    await exec(page, 'insertOrderedList', 'I');
    await caret(page, '#ed a', 0);
    await page.evaluate(() => window.editor.insertLink('https://b.example/'));
    expect(await html(page)).toContain('https://b.example/');
    await exec(page, 'undo');
    expect(await html(page)).toBe('<ol type="I"><li>x</li></ol><p><a href="https://a.example/">a</a></p>');
    await exec(page, 'undo');
    expect(await html(page)).toBe('<ol><li>x</li></ol><p><a href="https://a.example/">a</a></p>');
    expect(await page.evaluate(() => window.editor.checkSelectionState().canUndo)).toBe(false);
  });

  test('a mixed sequence undoes step by step and redoes back to the end', async ({ page }) => {
    await make(page, '<p>hello</p>');
    const states = [await html(page)];
    await page.locator('#ed').click(); await page.keyboard.press('End');
    await page.keyboard.type(' world'); states.push(await html(page));
    await sel(page, 0, 5); await exec(page, 'bold'); states.push(await html(page));
    await caret(page, '#ed p', 0); await exec(page, 'insertOrderedList', 'i'); states.push(await html(page));
    await exec(page, 'formatBlock', 'h2').catch(() => {}); // no-op inside a list in Chrome, must not add a step
    const end = await html(page);
    // typing " world" is two steps (" " then "world"), so walk back until the start
    const seen = [end];
    for (let i = 0; i < 10 && await page.evaluate(() => window.editor.undo()); i++) seen.push(await html(page));
    expect(seen.at(-1)).toBe(states[0]);
    for (const s of states) expect(seen).toContain(s);
    while (await page.evaluate(() => window.editor.redo()));
    expect(await html(page)).toBe(end);
  });

  test('typing is grouped per word; the caret is restored', async ({ page }) => {
    await make(page, '<p>x</p>');
    await page.locator('#ed').click(); await page.keyboard.press('End');
    await page.keyboard.type(' alpha beta');
    await exec(page, 'undo');
    // (a trailing space is kept visible as a non-breaking space by the browser)
    const text = () => page.evaluate(() => document.querySelector('#ed p').textContent.replace(/\u00a0/g, ' '));
    expect(await text()).toBe('x alpha ');
    await page.keyboard.type('gamma'); // caret is back where "beta" started
    expect(await text()).toBe('x alpha gamma');
  });

  test('keyboard shortcuts and the browser Edit-menu events use the editor history', async ({ page }) => {
    await make(page, '<p>one</p>');
    await caret(page, '#ed p', 1);
    await exec(page, 'insertOrderedList', 'a');
    await page.locator('#ed').focus();
    await page.keyboard.press('Control+z');
    expect(await html(page)).toBe('<p>one</p>');
    await page.keyboard.press('Control+y');
    expect(await html(page)).toBe('<ol type="a"><li>one</li></ol>');
    await page.keyboard.press('Control+Shift+z'); // nothing more to redo
    await page.evaluate(() => document.getElementById('ed').dispatchEvent(new InputEvent('beforeinput', { inputType: 'historyUndo', bubbles: true, cancelable: true })));
    expect(await html(page)).toBe('<p>one</p>');
  });

  test('a command that changes nothing adds no undo step', async ({ page }) => {
    await make(page, '<p>text</p>');
    await caret(page, '#ed p', 2);
    await exec(page, 'bold');
    expect(await page.evaluate(() => window.editor.checkSelectionState().canUndo)).toBe(false);
  });

  test('setHTML starts a new history; two editors keep separate histories', async ({ page }) => {
    await page.evaluate(() => {
      document.getElementById('root').innerHTML = '<div id="a"></div><div id="b"></div>';
      window.ea = new window.EditorCore(document.getElementById('a'), { initialValue: '<p>A</p>' });
      window.eb = new window.EditorCore(document.getElementById('b'), { initialValue: '<p>B</p>' });
    });
    await page.locator('#a').click(); await page.keyboard.press('End'); await page.keyboard.type('1');
    await page.locator('#b').click(); await page.keyboard.press('End'); await page.keyboard.type('2');
    await page.evaluate(() => window.ea.undo());
    expect(await page.evaluate(() => [document.getElementById('a').innerHTML, document.getElementById('b').innerHTML]))
      .toEqual(['<p>A</p>', '<p>B2</p>']);
    await page.evaluate(() => window.eb.setHTML('<p>new</p>'));
    expect(await page.evaluate(() => window.eb.undo())).toBe(false);
  });
});

test.describe('1.2.2: saved HTML allow-list (#5)', () => {
  const save = (page, html) => page.evaluate((h) => { window.editor.setHTML(h); return window.editor.getHTML(); }, html);

  test('page-overlay, tracking and script-like CSS is removed; allowed styles stay', async ({ page }) => {
    await make(page, '<p>x</p>');
    const out = await save(page, '<p style="position:fixed; inset:0; z-index:99999; color:#ff0000; font-size:18px; text-align:center">a</p>'
      + '<p style="background:url(https://t.example/p.gif) yellow; background-image:url(https://t.example/q.gif)">b</p>'
      + '<p style="color: var(--x); font-family: Georgia, serif; width: 100px; line-height: 1.5">c</p>');
    expect(out).not.toMatch(/position|z-index|inset|url\(|var\(|width/);
    expect(out).toContain('color: rgb(255, 0, 0)');
    expect(out).toContain('font-size: 18px');
    expect(out).toContain('text-align: center');
    expect(out).toContain('background-color: yellow');
    expect(out).toContain('font-family: Georgia, serif');
    expect(out).toContain('line-height: 1.5');
  });

  test('forms, classes, data attributes, svg and unsafe images are removed', async ({ page }) => {
    await make(page, '<p>x</p>');
    const out = await save(page, '<p class="hidden modal" data-x="1" id="main">p</p><form action="https://x.example"><input name="q"><button>Go</button></form>'
      + '<svg><a href="https://x.example">s</a></svg><img src="https://ok.example/a.png" alt="ok"><img src="data:image/svg+xml;base64,PHN2Zz4=">'
      + '<img src="javascript:alert(1)">');
    expect(out).not.toMatch(/class=|data-x|id=|<form|<input|<button|<svg|svg\+xml|javascript:/);
    expect(out).toContain('<p>p</p>');
    expect(out).toContain('<img src="https://ok.example/a.png" alt="ok">');
  });

  test('content written by 1.2.x round-trips unchanged in meaning', async ({ page }) => {
    await make(page, '<p>x</p>');
    const old = '<h2>Title</h2><p><b>bold</b> <i>it</i> <u>u</u> <strike>s</strike> <sub>2</sub> <sup>3</sup></p>'
      + '<p><font face="Georgia" size="5" color="#ff0000">font</font> <span style="background-color: rgb(255, 255, 0);">hi</span></p>'
      + '<p style="text-align: center;">centred</p>'
      + '<blockquote style="margin: 0 0 0 40px; border: none; padding: 0px;"><p>indented</p></blockquote>'
      + '<ol type="a"><li>one<ol type="i"><li>two</li></ol></li></ol><ul><li>dot</li></ul><hr>'
      + '<p><a href="https://example.com/" target="_blank" rel="noopener noreferrer">link</a></p><pre>code</pre>';
    const first = await save(page, old);
    const second = await save(page, first);
    expect(second).toBe(first);
    for (const piece of ['<b>bold</b>', '<font face="Georgia" size="5" color="#ff0000">', 'background-color: rgb(255, 255, 0)',
      'text-align: center', 'margin: 0px 0px 0px 40px', '<ol type="a">', '<ol type="i">', '<hr>', 'target="_blank"', '<pre>code</pre>']) {
      expect(first).toContain(piece);
    }
  });

  test('<hr> styles are allowed on lines only', async ({ page }) => {
    await make(page, '<p>x</p>');
    const out = await save(page, '<hr style="border-top: 2px dashed rgb(156, 163, 175); width: 75%; margin-left: auto; margin-right: auto"><p style="border-top: 5px solid red; width: 75%">p</p>');
    // Shorthand (Chrome, Firefox) or longhands (WebKit): the same line either way.
    const hr = await page.evaluate(() => { const h = document.querySelector('#ed hr'); return h && [h.style.borderTopWidth, h.style.borderTopStyle, h.style.borderTopColor, h.style.width].join('|'); });
    expect(hr).toBe('2px|dashed|rgb(156, 163, 175)|75%');
    expect(out).toContain('<p>p</p>');
  });

  test('CSS-wide keywords are removed (nothing left as an empty declaration)', async ({ page }) => {
    await make(page, '<p>x</p>');
    const out = await save(page, '<p style="color: inherit; background-color: initial; font-weight: bold; font-size: unset">a</p><p style="background: url(https://t.example/p.gif)">b</p>');
    expect(out).toBe('<p style="font-weight: bold;">a</p><p>b</p>');
  });
});

test.describe('1.2.2: paste is cleaned like saved HTML (#6)', () => {
  const syntheticPasteReadable = (page) => page.evaluate(() => {
    let seen = '';
    const t = document.createElement('div');
    t.addEventListener('paste', (e) => { seen = e.clipboardData ? e.clipboardData.getData('text/plain') : ''; });
    const dt = new DataTransfer(); dt.setData('text/plain', 'probe');
    t.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt }));
    return seen === 'probe';
  });
  const paste = (page, html, text = 'plain text') => page.evaluate(([h, t]) => {
    const dt = new DataTransfer();
    if (h) dt.setData('text/html', h);
    dt.setData('text/plain', t);
    document.getElementById('ed').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [html, text]);

  test('Word / web markup: unsafe and unknown parts removed in the editor itself, allowed styles kept', async ({ page }) => {
    await make(page, '<p>x</p>');
    test.skip(!(await syntheticPasteReadable(page)), 'this browser hides clipboard data of script-made paste events; check real paste by hand');

    await caret(page, '#ed p', 1);
    await paste(page, '<!--[if gte mso 9]><xml></xml><![endif]--><style>p{color:red}</style>'
      + '<p class="MsoNormal" style="margin:0cm;line-height:107%;font-size:11.0pt;font-family:Calibri,sans-serif;mso-fareast-language:EN-US;position:absolute">'
      + '<b>Word</b> <span style="color:#c00000;background:url(https://t.example/p.gif)">text</span><o:p></o:p></p>'
      + '<img src="x" onerror="window.pwned=1"><form><input></form>');
    await page.waitForTimeout(200);
    const live = await html(page);
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    expect(live).not.toMatch(/MsoNormal|mso-|position|url\(|<style|<form|<input|onerror|o:p|initial|:\s*;/);
    expect(await page.evaluate(() => document.querySelector('#ed b')?.textContent)).toBe('Word');
    expect(live).toMatch(/color: rgb\(192, 0, 0\)/);
    expect(live).toContain('font-size: 11pt'); // pasted size kept (it came with the content)
    // What the editor shows is what is saved (nothing the save would remove).
    expect(await page.evaluate(() => window.editor.getHTML())).toBe(live);
  });

  test('Ctrl+Shift+V pastes plain text; a paste is one undo step', async ({ page }) => {
    await make(page, '<p>x</p>');
    test.skip(!(await syntheticPasteReadable(page)), 'this browser hides clipboard data of script-made paste events; check real paste by hand');

    await page.locator('#ed').click(); await page.keyboard.press('End');
    // Like a real Ctrl+Shift+V: the key press and the paste event in the same task.
    await page.evaluate(() => {
      const ed = document.getElementById('ed');
      ed.dispatchEvent(new KeyboardEvent('keydown', { key: 'V', ctrlKey: true, shiftKey: true, bubbles: true }));
      const dt = new DataTransfer(); dt.setData('text/html', '<b>bold</b>'); dt.setData('text/plain', ' plain');
      ed.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    expect(await html(page)).toBe('<p>x plain</p>');
    await paste(page, '<i>more</i>', 'more');
    expect(await html(page)).toBe('<p>x plain<i>more</i></p>'); // no style added by the browser
    await page.evaluate(() => window.editor.undo());
    expect(await html(page)).toBe('<p>x plain</p>');
  });
});

test.describe('1.2.2: public selection API (#7)', () => {
  test('a saved selection survives focus moving into another input, and is restored exactly', async ({ page }) => {
    await make(page, '<p>one two three</p>');
    await page.evaluate(() => {
      const t = document.querySelector('#ed p').firstChild; document.getElementById('ed').focus();
      const r = document.createRange(); r.setStart(t, 4); r.setEnd(t, 7); getSelection().removeAllRanges(); getSelection().addRange(r);
      window.handle = window.editor.saveSelection();
      document.body.insertAdjacentHTML('beforeend', '<input id="popup-input">');
      document.getElementById('popup-input').focus();
    });
    expect(await page.evaluate(() => window.editor.restoreSelection(window.handle))).toBe(true);
    expect(await page.evaluate(() => getSelection().toString())).toBe('two');
    await exec(page, 'bold');
    expect(await html(page)).toBe('<p>one <b>two</b> three</p>');
  });

  test('a handle from another editor, or for text that is gone, is refused', async ({ page }) => {
    await page.evaluate(() => {
      document.getElementById('root').innerHTML = '<div id="a"></div><div id="b"></div>';
      window.ea = new window.EditorCore(document.getElementById('a'), { initialValue: '<p>A text</p>' });
      window.eb = new window.EditorCore(document.getElementById('b'), { initialValue: '<p>B text</p>' });
      const t = document.querySelector('#a p').firstChild; document.getElementById('a').focus();
      const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 1); getSelection().removeAllRanges(); getSelection().addRange(r);
      window.handle = window.ea.saveSelection();
    });
    expect(await page.evaluate(() => window.eb.restoreSelection(window.handle))).toBe(false);
    expect(await page.evaluate(() => { window.ea.setHTML('<p>replaced</p>'); return window.ea.restoreSelection(window.handle); })).toBe(false);
    expect(await page.evaluate(() => window.ea.restoreSelection(null))).toBe(false);
  });
});

test.describe('1.3.0: font size in px (#8)', () => {
  const sel = (page, a, b) => page.evaluate(([x, y]) => window.selectChars(x, y), [a, b]);
  const size = (page, v) => page.evaluate((x) => window.editor.setFontSize(x), v);
  const state = (page) => page.evaluate(() => window.editor.checkSelectionState().fontSize);

  test('part of a word: split at the edges, one span, the rest untouched', async ({ page }) => {
    await make(page, '<p>hello world</p>');
    expect(await sel(page, 6, 11)).toBe('world');
    expect(await size(page, 24)).toBe(true);
    expect(await html(page)).toBe('<p>hello <span style="font-size: 24px;">world</span></p>');
    expect(await state(page)).toBe('24');
  });

  test('across bold, italic, coloured text and a link: every style survives', async ({ page }) => {
    await make(page, '<p>a<b>bo<i>ld</i></b><font color="#ff0000">red</font><a href="https://x.example/">ln</a>z</p>');
    await sel(page, 1, 10); // "boldredln"
    await size(page, '18px');
    const out = await html(page);
    expect(out).toBe('<p>a<span style="font-size: 18px;"><b>bo<i>ld</i></b><font color="#ff0000">red</font><a href="https://x.example/">ln</a></span>z</p>');
  });

  test('partial selection inside a styled span keeps the span\'s colour on every piece', async ({ page }) => {
    await make(page, '<p><span style="color: rgb(255, 0, 0);">abcdef</span></p>');
    await sel(page, 2, 4);
    await size(page, 20);
    const out = await html(page);
    expect(out).toBe('<p><span style="color: rgb(255, 0, 0);">ab<span style="font-size: 20px;">cd</span>ef</span></p>');
    const colours = await page.evaluate(() => [...document.querySelectorAll('#ed span')].map((s) => getComputedStyle(s).color));
    expect(new Set(colours)).toEqual(new Set(['rgb(255, 0, 0)']));
  });

  test('a fully selected styled span gets the size itself (no extra wrapper)', async ({ page }) => {
    await make(page, '<p>x<span style="color: rgb(255, 0, 0);">red</span>y</p>');
    await sel(page, 1, 4);
    await size(page, 20);
    expect(await html(page)).toBe('<p>x<span style="color: rgb(255, 0, 0); font-size: 20px;">red</span>y</p>');
  });

  test('several paragraphs and list items; nested sizes and old <font size> replaced', async ({ page }) => {
    await make(page, '<p>one <font size="5">two</font></p><ul><li>th<span style="font-size: 30px;">ree</span></li></ul><p>four</p>');
    await sel(page, 4, 14); // "two" .. "fo"
    await size(page, 14);
    const out = await html(page);
    expect(out).toBe('<p>one <span style="font-size: 14px;">two</span></p><ul><li><span style="font-size: 14px;">three</span></li></ul><p><span style="font-size: 14px;">fo</span>ur</p>');
    expect(await state(page)).toBe('14');
  });

  test('a fully selected <sub> stays relatively smaller', async ({ page }) => {
    await make(page, '<p>H<sub>2</sub>O</p>');
    await sel(page, 0, 3);
    await size(page, 32);
    expect(await html(page)).toBe('<p><span style="font-size: 32px;">H<sub>2</sub>O</span></p>');
  });

  test('resizing the same text again changes the span, and neighbours merge', async ({ page }) => {
    await make(page, '<p>abcdef</p>');
    await sel(page, 0, 3); await size(page, 20);
    await sel(page, 3, 6); await size(page, 20);
    expect(await html(page)).toBe('<p><span style="font-size: 20px;">abcdef</span></p>');
    await sel(page, 0, 6); await size(page, 12);
    expect(await html(page)).toBe('<p><span style="font-size: 12px;">abcdef</span></p>');
  });

  test('one undo step; redo restores it exactly', async ({ page }) => {
    await make(page, '<p>hello <b>world</b></p>');
    await sel(page, 3, 9);
    await size(page, 28);
    const after = await html(page);
    await page.evaluate(() => window.editor.undo());
    expect(await html(page)).toBe('<p>hello <b>world</b></p>');
    await page.evaluate(() => window.editor.redo());
    expect(await html(page)).toBe(after);
  });

  test('invalid sizes are refused and change nothing', async ({ page }) => {
    await make(page, '<p>hello</p>');
    await sel(page, 0, 5);
    for (const bad of [7, 97, 0, -12, NaN, 'abc', '12abc', '', '1e2', null]) {
      expect(await size(page, bad)).toBe(false);
    }
    expect(await html(page)).toBe('<p>hello</p>');
    expect(await page.evaluate(() => window.editor.checkSelectionState().canUndo)).toBe(false);
    expect(await size(page, '10.55')).toBe(true);
    expect(await html(page)).toBe('<p><span style="font-size: 10.6px;">hello</span></p>');
  });

  test('a disabled editor is not changed through the API', async ({ page }) => {
    await make(page, '<p>hello</p>');
    await sel(page, 0, 5);
    await page.evaluate(() => window.editor.setEditable(false));
    expect(await size(page, 20)).toBe(false);
    expect(await html(page)).toBe('<p>hello</p>');
  });

  test('caret only: the size applies to the next typed text', async ({ page }) => {
    await make(page, '<p>ab</p>');
    await caret(page, '#ed p', 1);
    expect(await size(page, 30)).toBe(true);
    expect(await state(page)).toBe('30');
    await page.keyboard.type('XY');
    expect(await html(page)).toBe('<p>a<span style="font-size: 30px;">XY</span>b</p>');
    await page.evaluate(() => window.editor.undo());
    expect(await html(page)).toBe('<p>ab</p>');
  });

  test('caret only: moving the caret cancels the chosen size', async ({ page }) => {
    await make(page, '<p>ab</p>');
    await caret(page, '#ed p', 1);
    await size(page, 30);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('Z');
    expect(await html(page)).toBe('<p>abZ</p>');
  });

  test('mixed selection shows an empty size; the caret shows the computed size', async ({ page }) => {
    await make(page, '<p>ab<span style="font-size: 30px;">cd</span></p>');
    await sel(page, 0, 4);
    expect(await state(page)).toBe('');
    await caret(page, '#ed span', 1);
    expect(await state(page)).toBe('30');
  });

  test('round-trip: saved HTML looks the same in a new editor', async ({ page }) => {
    await make(page, '<p>hello <b>world</b> again</p>');
    await sel(page, 3, 13); await size(page, 22);
    const first = await page.evaluate(() => window.editor.getHTML());
    await make(page, first);
    expect(await page.evaluate(() => window.editor.getHTML())).toBe(first);
  });
});

test.describe('1.3.0: line height (#9)', () => {
  const sel = (page, a, b) => page.evaluate(([x, y]) => window.selectChars(x, y), [a, b]);
  const lh = (page, v) => page.evaluate((x) => window.editor.setLineHeight(x), v);
  const state = (page) => page.evaluate(() => window.editor.checkSelectionState().lineHeight);
  const DOC = '<h2>Head</h2><p>para</p><ul><li>one<ul><li>two</li></ul></li></ul><blockquote><p>quote</p></blockquote><pre>code</pre><p>after</p>';

  test('heading, paragraph, nested list items, quote paragraph and code block; nothing outside', async ({ page }) => {
    await make(page, DOC);
    await sel(page, 1, 21); // "ead" .. "co"
    expect(await lh(page, 1.5)).toBe(true);
    expect(await html(page)).toBe('<h2 style="line-height: 1.5;">Head</h2><p style="line-height: 1.5;">para</p>'
      + '<ul><li style="line-height: 1.5;">one<ul><li style="line-height: 1.5;">two</li></ul></li></ul>'
      + '<blockquote><p style="line-height: 1.5;">quote</p></blockquote><pre style="line-height: 1.5;">code</pre><p>after</p>');
    expect(await state(page)).toBe('1.5');
  });

  test('a caret sets only its own block; Default removes it; mixed selection reports null', async ({ page }) => {
    await make(page, '<p>a</p><p>b</p>');
    await caret(page, '#ed p:last-child', 1);
    await lh(page, '2');
    expect(await html(page)).toBe('<p>a</p><p style="line-height: 2;">b</p>');
    expect(await state(page)).toBe('2');
    await sel(page, 0, 2);
    expect(await state(page)).toBeNull();
    await caret(page, '#ed p:first-child', 0);
    expect(await state(page)).toBe('');
    await caret(page, '#ed p:last-child', 0);
    await lh(page, null);
    expect(await html(page)).toBe('<p>a</p><p>b</p>');
  });

  test('existing styles on the block are kept', async ({ page }) => {
    await make(page, '<p style="text-align: center;">a</p>');
    await caret(page, '#ed p', 1);
    await lh(page, 1.15);
    expect(await html(page)).toBe('<p style="text-align: center; line-height: 1.15;">a</p>');
  });

  test('one undo step; redo restores it; invalid values and a disabled editor change nothing', async ({ page }) => {
    await make(page, '<p>a</p><p>b</p>');
    await sel(page, 0, 2);
    await lh(page, 3);
    const after = await html(page);
    await page.evaluate(() => window.editor.undo());
    expect(await html(page)).toBe('<p>a</p><p>b</p>');
    await page.evaluate(() => window.editor.redo());
    expect(await html(page)).toBe(after);
    for (const bad of [0, 6, -1, 'abc', '1.5em', NaN]) expect(await lh(page, bad)).toBe(false);
    await page.evaluate(() => window.editor.setEditable(false));
    expect(await lh(page, 1)).toBe(false);
    expect(await html(page)).toBe(after);
  });

  test('round-trip keeps the line height', async ({ page }) => {
    await make(page, '<p>a</p><ol><li>b</li></ol>');
    await sel(page, 0, 2);
    await lh(page, 2.5);
    const first = await page.evaluate(() => window.editor.getHTML());
    expect(first).toBe('<p style="line-height: 2.5;">a</p><ol><li style="line-height: 2.5;">b</li></ol>');
    await make(page, first);
    expect(await page.evaluate(() => window.editor.getHTML())).toBe(first);
  });
});

test.describe('1.3.0: list styles (#11)', () => {
  const style = (page, v) => page.evaluate((x) => window.editor.setListStyle(x), v);
  const sel = (page, a, b) => page.evaluate(([x, y]) => window.selectChars(x, y), [a, b]);
  const st = (page) => page.evaluate(() => { const s = window.editor.checkSelectionState(); return [s.listType, s.bulletStyle]; });

  test('a nested list style change never touches the parent list', async ({ page }) => {
    await make(page, '<ol type="a"><li>one<ul><li>two</li></ul></li></ol>');
    await caret(page, '#ed ul li', 1);
    expect(await st(page)).toEqual([null, 'circle']); // browsers show nested bullets as circles
    await style(page, 'square');
    expect(await html(page)).toBe('<ol type="a"><li>one<ul style="list-style-type: square;"><li>two</li></ul></li></ol>');
    await caret(page, '#ed ol > li', 1);
    await style(page, 'I');
    expect(await html(page)).toBe('<ol type="I"><li>one<ul style="list-style-type: square;"><li>two</li></ul></li></ol>');
  });

  test('converting a nested UL ↔ OL changes only that list, children and nesting kept', async ({ page }) => {
    await make(page, '<ul><li>one<ul><li>two</li><li>three</li></ul></li><li>four</li></ul>');
    await caret(page, '#ed ul ul li', 1);
    await style(page, 'i');
    expect(await html(page)).toBe('<ul><li>one<ol type="i"><li>two</li><li>three</li></ol></li><li>four</li></ul>');
    expect(await st(page)).toEqual(['i', null]);
    await style(page, 'disc');
    expect(await html(page)).toBe('<ul><li>one<ul style="list-style-type: disc;"><li>two</li><li>three</li></ul></li><li>four</li></ul>');
  });

  test('no list: a styled list is created; toggling it off and on again works', async ({ page }) => {
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await style(page, 'A');
    expect(await html(page)).toBe('<ol type="A"><li>x</li></ol>');
    await exec(page, 'insertOrderedList');
    expect(await html(page)).toBe('<p>x</p>');
    await exec(page, 'insertOrderedList');
    expect(await html(page)).toBe('<ol><li>x</li></ol>');
  });

  test('turning a list off gives paragraphs, one per item, not bare lines', async ({ page }) => {
    await make(page, '<ul><li>one</li><li><b>two</b></li></ul><p>after</p>');
    await sel(page, 1, 5);
    await exec(page, 'insertUnorderedList');
    expect(await html(page)).toBe('<p>one</p><p><b>two</b></p><p>after</p>');
    expect(await page.evaluate(() => getSelection().toString().replace(/\s+/g, ''))).toBe('netw'); // selection kept
  });

  test('several selected items in different lists all get the style', async ({ page }) => {
    await make(page, '<ol><li>aa</li></ol><p>mid</p><ol type="i"><li>bb</li></ol>');
    await sel(page, 1, 6);
    await style(page, 'a');
    expect(await html(page)).toBe('<ol type="a"><li>aa</li></ol><p>mid</p><ol type="a"><li>bb</li></ol>');
  });

  test('pasted / loaded bullet styles are reported and can be changed; undo / redo is one step', async ({ page }) => {
    await make(page, '<ul style="list-style-type: square;"><li>one</li></ul>');
    await caret(page, '#ed li', 1);
    expect(await st(page)).toEqual([null, 'square']);
    await style(page, 'circle');
    const after = await html(page);
    expect(after).toBe('<ul style="list-style-type: circle;"><li>one</li></ul>');
    await page.evaluate(() => window.editor.undo());
    expect(await html(page)).toBe('<ul style="list-style-type: square;"><li>one</li></ul>');
    await page.evaluate(() => window.editor.redo());
    expect(await html(page)).toBe(after);
  });

  test('1 → a → i numbering on indent is kept', async ({ page }) => {
    await make(page, '<ol><li>one</li><li>two</li><li>three</li></ol>');
    await caret(page, '#ed li:nth-child(2)', 1);
    await exec(page, 'indent');
    await caret(page, '#ed ol ol li', 1);
    expect(await st(page)).toEqual(['a', null]);
  });

  test('invalid styles and a disabled editor change nothing', async ({ page }) => {
    await make(page, '<ul><li>one</li></ul>');
    await caret(page, '#ed li', 1);
    for (const bad of ['decimal', 'x', '', 'none']) expect(await style(page, bad)).toBe(false);
    await page.evaluate(() => window.editor.setEditable(false));
    expect(await style(page, 'square')).toBe(false);
    expect(await html(page)).toBe('<ul><li>one</li></ul>');
  });
});

test.describe('1.3.0 review fixes: input method text gets the size chosen at the caret', () => {
  test('composition (simulated, every browser): committed text gets the pending size', async ({ page }) => {
    await make(page, '<p>ab</p>');
    await caret(page, '#ed p', 1);
    await page.evaluate(() => window.editor.setFontSize(30));
    await page.evaluate(() => {
      const ed = document.getElementById('ed');
      const t = ed.querySelector('p').firstChild;
      ed.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }));
      t.insertData(1, '日本');
      const r = document.createRange(); r.setStart(t, 3); r.collapse(true);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      ed.dispatchEvent(new CompositionEvent('compositionend', { data: '日本' }));
    });
    expect(await html(page)).toBe('<p>a<span style="font-size: 30px;">日本</span>b</p>');
    expect(await page.evaluate(() => { const r = getSelection().getRangeAt(0); return r.collapsed && r.startContainer.data === '日本' && r.startOffset === 2; })).toBe(true);
  });

  test('without a pending size, a composition is left alone', async ({ page }) => {
    await make(page, '<p>ab</p>');
    await caret(page, '#ed p', 1);
    await page.evaluate(() => {
      const ed = document.getElementById('ed');
      const t = ed.querySelector('p').firstChild;
      ed.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }));
      t.insertData(1, '日本');
      ed.dispatchEvent(new CompositionEvent('compositionend', { data: '日本' }));
    });
    expect(await html(page)).toBe('<p>a日本b</p>');
  });

  test('real IME composition (Chrome DevTools protocol), then one undo restores the text', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'IME input is driven through Chrome\'s DevTools protocol');
    await make(page, '<p>ab</p>');
    await caret(page, '#ed p', 1);
    await page.evaluate(() => window.editor.setFontSize(30));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.imeSetComposition', { text: 'に', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.imeSetComposition', { text: 'にほ', selectionStart: 2, selectionEnd: 2 });
    await cdp.send('Input.insertText', { text: '日本' });
    await expect.poll(() => html(page)).toBe('<p>a<span style="font-size: 30px;">日本</span>b</p>');
    await page.keyboard.type('X'); // typing on continues in the same size
    expect(await html(page)).toBe('<p>a<span style="font-size: 30px;">日本X</span>b</p>');
    await page.evaluate(() => { window.editor.undo(); });
    expect(await html(page)).toBe('<p>ab</p>');
  });
});

test.describe('1.3.0 manual-test fixes: copy and paste', () => {
  // Firefox hides clipboard data of script-made copy / paste events (real ones work).
  test.beforeEach(async ({ page }) => {
    await make(page, '<p>x</p>');
    const readable = await page.evaluate(() => {
      let seen = '';
      const t = document.createElement('div');
      t.addEventListener('paste', (e) => { seen = e.clipboardData ? e.clipboardData.getData('text/plain') : ''; });
      const dt = new DataTransfer(); dt.setData('text/plain', 'probe');
      t.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt }));
      return seen === 'probe';
    });
    test.skip(!readable, 'this browser hides clipboard data of script-made events; check real copy / paste by hand');
  });
  const paste = (page, html, text = '') => page.evaluate(([h, t]) => {
    const dt = new DataTransfer(); dt.setData('text/html', h); dt.setData('text/plain', t);
    document.getElementById('ed').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [html, text]);
  const copy = (page, type = 'copy') => page.evaluate((ty) => {
    const dt = new DataTransfer();
    document.getElementById('ed').dispatchEvent(new ClipboardEvent(ty, { clipboardData: dt, bubbles: true, cancelable: true }));
    return { html: dt.getData('text/html'), text: dt.getData('text/plain') };
  }, type);

  test('paste from another page: its default colour, background, font and size are dropped; a red word is kept', async ({ page }) => {
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    const base = 'color: rgb(32, 32, 32); background-color: rgb(255, 255, 255); font-family: &quot;Source Sans Pro&quot;, sans-serif; font-size: 18px;';
    await paste(page, `<p><span style="${base}">Pasted text from a light page </span><span style="${base} color: rgb(255, 0, 0);">red</span><b style="${base}"> and bold</b></p>`);
    const out = await html(page);
    expect(out).not.toMatch(/rgb\(32, 32, 32\)|rgb\(255, 255, 255\)|Source Sans|18px/);
    expect(out).toContain('<span style="color: rgb(255, 0, 0);">red</span>');
    expect(out).toContain('<b> and bold</b>');
  });

  test('a dark page pasted into the editor loses its white text and dark background too', async ({ page }) => {
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await paste(page, '<span style="color: rgb(255, 255, 255); background-color: rgb(17, 24, 39);">dark page text</span>');
    expect(await html(page)).toBe('<p>xdark page text</p>');
  });

  test('a highlight on a small part survives; with no page defaults nothing is removed', async ({ page }) => {
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await paste(page, '<p>plain words here <span style="background-color: rgb(255, 255, 0);">marked</span></p>');
    expect(await html(page)).toContain('<span style="background-color: rgb(255, 255, 0);">marked</span>');
  });

  test('copy writes the editor\'s clean HTML (with formatting the selection sits inside); paste of it is kept as-is', async ({ page }) => {
    await make(page, '<p>a<span style="color: rgb(255, 0, 0);"><b>redbold</b></span>z</p>');
    await page.evaluate(() => window.selectChars(2, 5)); // "edb"
    const data = await copy(page);
    expect(data.text).toBe('edb');
    expect(data.html).toContain('data-ae-clipboard');
    expect(data.html).toContain('<span style="color: rgb(255, 0, 0);"><b>edb</b></span>');
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await paste(page, data.html, data.text);
    // Kept, even though one colour covers all of it (it is real formatting, not a page default).
    // (Chrome may merge the span into the <b>: same look.)
    const look = await page.evaluate(() => {
      const t = [...document.querySelectorAll('#ed *')].find((el) => el.textContent === 'edb' && !el.children.length);
      const cs = getComputedStyle(t);
      return [cs.color, Number(cs.fontWeight) >= 700];
    });
    expect(look).toEqual(['rgb(255, 0, 0)', true]);
  });

  test('cut removes the selection as one undo step', async ({ page }) => {
    await make(page, '<p>hello world</p>');
    await page.evaluate(() => window.selectChars(5, 11));
    const data = await copy(page, 'cut');
    expect(data.text).toBe(' world');
    expect(await html(page)).toBe('<p>hello</p>');
    await page.evaluate(() => window.editor.undo());
    expect(await html(page)).toBe('<p>hello world</p>');
  });
});

test('1.3.0: a selected horizontal line (Firefox click) then a bullet: the line stays out of the list', async ({ page }) => {
  await make(page, '<p>Hello</p><hr><p>after</p>');
  await page.evaluate(() => {
    const ed = document.getElementById('ed'); ed.focus();
    const r = document.createRange(); r.setStart(ed, 1); r.setEnd(ed, 2); // the <hr> itself
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });
  await exec(page, 'insertUnorderedList');
  await page.keyboard.type('aaa');
  expect(await html(page)).toBe('<p>Hello</p><hr><ul><li>aaa</li></ul><p>after</p>');
});

test('1.3.0: a horizontal line that a list command wrapped into an item is moved out above the list', async ({ page }) => {
  await make(page, '<p>Hello</p><hr><p>after</p>');
  // Whatever the browser selected, the line never stays inside a list item.
  await page.evaluate(() => {
    const ed = document.getElementById('ed'); ed.focus();
    const r = document.createRange(); r.setStart(ed, 1); r.setEnd(ed.querySelectorAll('p')[1].firstChild, 0);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });
  await exec(page, 'insertUnorderedList');
  expect(await html(page)).not.toMatch(/<li>[^]*<hr>/);
  await page.keyboard.type('aaa');
  expect(await html(page)).toMatch(/<hr><ul><li>aaa<\/li><\/ul>/); // typing goes into the new item
  await make(page, '<ul><li>x<hr></li></ul>');
  await caret(page, '#ed li', 1);
  await page.evaluate(() => window.editor.setListStyle('square'));
  expect(await html(page)).toBe('<hr><ul style="list-style-type: square;"><li>x</li></ul>');
});

test('1.3.0: leaving a code block works with WebKit\'s line breaks ("\\n" text + placeholder)', async ({ page }) => {
  await make(page, '<pre>code</pre>');
  await page.evaluate(() => {
    const pre = document.querySelector('#ed pre');
    pre.firstChild.data = 'code\nmore\n\n'; // what WebKit leaves after "more" + Enter
    document.getElementById('ed').focus();
    const r = document.createRange(); r.setStart(pre.firstChild, 'code\nmore\n'.length); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });
  await page.keyboard.press('Enter');
  await page.keyboard.type('after');
  expect(await html(page)).toBe('<pre>code\nmore</pre><p>after</p>');
});

test('1.3.0: leaving a code block trims line breaks spread over several text nodes', async ({ page }) => {
  await make(page, '<pre>code</pre>');
  await page.evaluate(() => {
    const pre = document.querySelector('#ed pre');
    pre.firstChild.data = 'code\nmore\n';
    pre.appendChild(document.createTextNode('\n'));
    const placeholder = document.createTextNode('');
    pre.appendChild(placeholder);
    document.getElementById('ed').focus();
    const r = document.createRange(); r.setStart(pre.childNodes[1], 1); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });
  await page.keyboard.press('Enter');
  await page.keyboard.type('after');
  expect(await html(page)).toBe('<pre>code\nmore</pre><p>after</p>');
});

test.describe('1.4.0: colours (#13)', () => {
  const sel = (page, a, b) => page.evaluate(([x, y]) => window.selectChars(x, y), [a, b]);
  const set = (page, kind, c) => page.evaluate(([k, v]) => window.editor.setColor(k, v), [kind, c]);
  const remove = (page, kind) => page.evaluate((k) => window.editor.removeColor(k), kind);
  const colorOf = (page, text) => page.evaluate((t) => {
    const w = document.createTreeWalker(document.getElementById('ed'), NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.includes(t)) return getComputedStyle(n.parentElement).color;
    return null;
  }, text);

  test('removing the colour from part of a word splits it at the selection edges', async ({ page }) => {
    await make(page, '<p><font color="#ff0000">abcdef</font></p>');
    await sel(page, 2, 4);
    expect(await remove(page, 'text')).toBe(true);
    expect(await html(page)).toBe('<p><font color="#ff0000">ab</font>cd<font color="#ff0000">ef</font></p>');
  });

  test('removing keeps nested bold / italic and does not merge unrelated text', async ({ page }) => {
    await make(page, '<p><span style="color: rgb(255, 0, 0);">ab<b>cd</b>ef</span> mid <span style="color: rgb(0, 0, 255);">gh</span></p>');
    await sel(page, 1, 5); // "bcde"
    await remove(page, 'text');
    expect(await html(page)).toBe('<p><span style="color: rgb(255, 0, 0);">a</span>b<b>cd</b>e<span style="color: rgb(255, 0, 0);">f</span> mid <span style="color: rgb(0, 0, 255);">gh</span></p>');
    expect(await colorOf(page, 'gh')).toBe('rgb(0, 0, 255)');
  });

  test('highlight is removed independently of the text colour', async ({ page }) => {
    await make(page, '<p><span style="color: rgb(255, 0, 0); background-color: rgb(255, 255, 0);">word</span></p>');
    await sel(page, 0, 4);
    expect(await page.evaluate(() => { const s = window.editor.checkSelectionState(); return [s.textColor, s.highlightColor]; })).toEqual(['#ff0000', '#ffff00']);
    await remove(page, 'highlight');
    expect(await html(page)).toBe('<p><span style="color: rgb(255, 0, 0);">word</span></p>');
  });

  test('setColor applies any CSS colour; one undo step; invalid colours, a caret-only remove and a disabled editor are refused', async ({ page }) => {
    await make(page, '<p>hello</p>');
    await sel(page, 0, 5);
    expect(await set(page, 'text', 'rgb(0, 128, 0)')).toBe(true);
    expect(await colorOf(page, 'hello')).toBe('rgb(0, 128, 0)');
    await page.evaluate(() => window.editor.undo());
    expect(await html(page)).toBe('<p>hello</p>');
    for (const bad of ['nope', '#12', 'url(x)', 'inherit']) expect(await set(page, 'text', bad)).toBe(false);
    await caret(page, '#ed p', 2);
    expect(await remove(page, 'text')).toBe(false);
    await sel(page, 0, 5);
    await page.evaluate(() => window.editor.setEditable(false));
    expect(await set(page, 'highlight', '#ffff00')).toBe(false);
    expect(await html(page)).toBe('<p>hello</p>');
  });

  test('round-trip keeps colours', async ({ page }) => {
    await make(page, '<p>one two</p>');
    await sel(page, 0, 3); await set(page, 'text', '#cc0000');
    await sel(page, 4, 7); await set(page, 'highlight', '#fff2cc');
    const first = await page.evaluate(() => window.editor.getHTML());
    await make(page, first);
    expect(await page.evaluate(() => window.editor.getHTML())).toBe(first);
  });
});

test.describe('1.4.0: horizontal line styles (#14)', () => {
  const hrStyle = (page, i = 0) => page.evaluate((n) => { const h = document.querySelectorAll('#ed hr')[n]; const c = getComputedStyle(h); return h && [c.borderTopStyle, c.borderTopWidth, c.borderTopColor, h.style.width || '100%', c.borderBottomWidth]; }, i);
  const st = (page) => page.evaluate(() => window.editor.checkSelectionState().horizontalRule);

  test('insert with options; one undo step', async ({ page }) => {
    await make(page, '<p>text</p>');
    await caret(page, '#ed p', 4);
    expect(await page.evaluate(() => window.editor.insertHorizontalRule({ style: 'dotted', thickness: 2, color: '#ff0000', width: 50 }))).toBe(true);
    expect(await hrStyle(page)).toEqual(['dotted', '2px', 'rgb(255, 0, 0)', '50%', '0px']);
    await page.evaluate(() => window.editor.undo());
    expect(await html(page)).toBe('<p>text</p>');
  });

  test('caret next to a line: it is the target; changing one option keeps the others; undo restores the previous style', async ({ page }) => {
    await make(page, '<p>a</p><hr style="border-width: 2px 0px 0px; border-top-style: dashed; border-top-color: rgb(0, 0, 255);"><p>b</p>');
    await caret(page, '#ed p:last-of-type', 0); // start of the line after it
    expect(await st(page)).toMatchObject({ style: 'dashed', thickness: 2, color: '#0000ff', selected: false });
    expect(await page.evaluate(() => window.editor.styleHorizontalRule({ width: 75 }))).toBe(true);
    expect(await hrStyle(page)).toEqual(['dashed', '2px', 'rgb(0, 0, 255)', '75%', '0px']);
    await page.evaluate(() => window.editor.styleHorizontalRule({ color: null }));
    expect(await hrStyle(page)).toEqual(['dashed', '2px', 'rgb(156, 163, 175)', '75%', '0px']); // default grey
    await page.evaluate(() => window.editor.undo());
    expect(await hrStyle(page)).toEqual(['dashed', '2px', 'rgb(0, 0, 255)', '75%', '0px']);
    await caret(page, '#ed p:last-of-type', 1); // not next to the line any more
    expect(await st(page)).toBeNull();
    expect(await page.evaluate(() => window.editor.styleHorizontalRule({ width: 50 }))).toBe(false);
  });

  test('a double line is at least 3px; plain lines keep the browser look when only the width changes', async ({ page }) => {
    await make(page, '<hr><p>x</p>');
    await caret(page, '#ed p', 0);
    await page.evaluate(() => window.editor.styleHorizontalRule({ width: 50 }));
    expect(await html(page)).toBe('<hr style="width: 50%; margin-left: auto; margin-right: auto;"><p>x</p>');
    await page.evaluate(() => window.editor.styleHorizontalRule({ style: 'double' }));
    expect((await hrStyle(page)).slice(0, 2)).toEqual(['double', '3px']);
  });

  test('consecutive lines, and lines first / last: delete puts the caret in the neighbour', async ({ page }) => {
    await make(page, '<hr><hr><p>mid</p><hr>');
    await caret(page, '#ed p', 3); // end of "mid": next to the last line
    expect(await page.evaluate(() => window.editor.deleteHorizontalRule())).toBe(true);
    expect(await html(page)).toBe('<hr><hr><p>mid</p>');
    await caret(page, '#ed p', 0); // start of "mid": next to the second line
    await page.evaluate(() => window.editor.deleteHorizontalRule());
    await page.evaluate(() => window.editor.deleteHorizontalRule()); // caret now next to the first line
    expect(await html(page)).toBe('<p>mid</p>');
  });

  test('invalid options and a disabled editor change nothing; the selection outline is never saved', async ({ page }) => {
    await make(page, '<p>a</p><hr><p>b</p>');
    await caret(page, '#ed p:last-of-type', 0);
    for (const bad of [{ style: 'wavy' }, { thickness: 9 }, { width: 60 }, { color: 'url(x)' }]) {
      expect(await page.evaluate((o) => window.editor.styleHorizontalRule(o), bad)).toBe(false);
    }
    await page.evaluate(() => document.querySelector('#ed hr').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })));
    expect(await page.evaluate(() => document.querySelector('#ed hr').className)).toBe('ae-hr-selected');
    expect(await page.evaluate(() => window.editor.getHTML())).toBe('<p>a</p><hr><p>b</p>');
    await page.evaluate(() => window.editor.setEditable(false));
    expect(await page.evaluate(() => window.editor.deleteHorizontalRule())).toBe(false);
    expect(await page.evaluate(() => window.editor.insertHorizontalRule())).toBe(false);
  });

  test('round-trip keeps line styles', async ({ page }) => {
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await page.evaluate(() => window.editor.insertHorizontalRule({ style: 'double', thickness: 4, color: '#16a34a', width: 75 }));
    const first = await page.evaluate(() => window.editor.getHTML());
    await make(page, first);
    expect(await page.evaluate(() => window.editor.getHTML())).toBe(first);
  });
});

test.describe('1.4.0 review: colour removal edge cases', () => {
  const run = (page, html, a, b) => page.evaluate(([h, x, y]) => {
    window.makeEditor(h); window.selectChars(x, y); window.editor.removeColor('text');
    return [document.getElementById('ed').innerHTML, getSelection().toString()];
  }, [html, a, b]);

  test('nested coloured spans: both colours removed inside the selection, kept outside', async ({ page }) => {
    await make(page, '<p>x</p>');
    const [out, sel] = await run(page, '<p><span style="color: rgb(255, 0, 0);">ab<span style="color: rgb(0, 0, 255);">cd</span>ef</span></p>', 1, 5);
    expect(out).toBe('<p><span style="color: rgb(255, 0, 0);">a</span>bcde<span style="color: rgb(255, 0, 0);">f</span></p>');
    expect(sel).toBe('bcde'); // selection kept on the same text
  });

  test('a link inside coloured text: the link stays one link, no empty link copies', async ({ page }) => {
    await make(page, '<p>x</p>');
    const [out] = await run(page, '<p><span style="color: rgb(255, 0, 0);">go <a href="https://x.example/">here</a> now</span></p>', 3, 7);
    expect(out).toBe('<p><span style="color: rgb(255, 0, 0);">go </span><a href="https://x.example/">here</a><span style="color: rgb(255, 0, 0);"> now</span></p>');
    expect(out.match(/<a /g)).toHaveLength(1);
  });

  test('part of a link inside coloured text: the link keeps its address on both parts', async ({ page }) => {
    await make(page, '<p>x</p>');
    const [out] = await run(page, '<p><span style="color: rgb(255, 0, 0);"><a href="https://x.example/">abcd</a></span></p>', 0, 2);
    expect(out).toBe('<p><a href="https://x.example/">ab</a><span style="color: rgb(255, 0, 0);"><a href="https://x.example/">cd</a></span></p>');
  });

  test('a selection across differently coloured elements, bold and blocks', async ({ page }) => {
    await make(page, '<p>x</p>');
    let [out] = await run(page, '<p><span style="color: rgb(255, 0, 0);">red</span> <b><span style="color: rgb(0, 0, 255);">blue</span></b></p>', 1, 6);
    expect(out).toBe('<p><span style="color: rgb(255, 0, 0);">r</span>ed <b>bl<span style="color: rgb(0, 0, 255);">ue</span></b></p>');
    [out] = await run(page, '<p><font color="#ff0000">one</font></p><ul><li><font color="#00ff00">two</font></li></ul>', 1, 5);
    expect(out).toBe('<p><font color="#ff0000">o</font>ne</p><ul><li>tw<font color="#00ff00">o</font></li></ul>');
  });
});

test.describe('1.4.0 review: horizontal lines in tables, lists and quotes', () => {
  const caretAfterLine = (page, sel) => page.evaluate((q) => {
    const el = document.querySelector('#ed ' + q); document.getElementById('ed').focus();
    const hr = el.querySelector('hr'); const r = document.createRange(); r.setStartAfter(hr); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }, sel);

  test('a line inside a table cell: caret next to it finds it; styling keeps it in the cell', async ({ page }) => {
    await make(page, '<table><tbody><tr><td>a<hr>b</td></tr></tbody></table>');
    await caretAfterLine(page, 'td');
    expect(await page.evaluate(() => window.editor.checkSelectionState().horizontalRule)).toMatchObject({ selected: false });
    expect(await page.evaluate(() => window.editor.styleHorizontalRule({ style: 'dashed' }))).toBe(true);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#ed td hr')).borderTopStyle)).toBe('dashed');
  });

  test('a line inside a list item (older content): found from the caret, and deletable', async ({ page }) => {
    await make(page, '<ul><li>one<hr>two</li></ul>');
    await caretAfterLine(page, 'li');
    expect(await page.evaluate(() => window.editor.deleteHorizontalRule())).toBe(true);
    expect(await html(page)).toBe('<ul><li>onetwo</li></ul>');
  });

  test('caret at the start of a quote right after a line; text on both sides of the caret finds nothing', async ({ page }) => {
    await make(page, '<hr><blockquote><p>quoted</p></blockquote>');
    await caret(page, '#ed blockquote p', 0);
    expect(await page.evaluate(() => window.editor.checkSelectionState().horizontalRule)).not.toBeNull();
    await caret(page, '#ed blockquote p', 3);
    expect(await page.evaluate(() => window.editor.checkSelectionState().horizontalRule)).toBeNull();
  });
});

test.describe('1.4.1: alignment and block format by the editor (#20)', () => {
  const run = (page, html, at, cmd, val) => page.evaluate(([h, a, c, v]) => {
    window.makeEditor(h);
    if (typeof a === 'string') window.caretIn(a, 1); else window.selectChars(a[0], a[1]);
    window.editor.execCmd(c, v);
    const st = window.editor.checkSelectionState();
    return { html: document.getElementById('ed').innerHTML, sel: getSelection().toString().replace(/\s+/g, ''), heading: st.heading, alignment: st.alignment };
  }, [html, at, cmd, val]);

  test('alignment: same output as before (text-align per block), state read from the content', async ({ page }) => {
    await make(page, '<p>x</p>');
    let r = await run(page, '<p>one</p><ul><li>two</li></ul>', [0, 5], 'justifyCenter');
    expect(r.html).toBe('<p style="text-align: center;">one</p><ul><li style="text-align: center;">two</li></ul>');
    expect(r.alignment).toBe('center');
    r = await run(page, '<p style="text-align: center;">one</p>', '#ed p', 'justifyLeft');
    expect(r.html).toBe('<p style="text-align: left;">one</p>');
    r = await run(page, '<table><tbody><tr><td>cell</td></tr></tbody></table>', '#ed td', 'justifyFull');
    expect(r.html).toBe('<table><tbody><tr><td style="text-align: justify;">cell</td></tr></tbody></table>');
    expect(r.alignment).toBe('justify');
  });

  test('headings: paragraph ↔ heading keeps styles; inside a list item nothing changes', async ({ page }) => {
    await make(page, '<p>x</p>');
    let r = await run(page, '<h2 style="text-align: center;">one</h2>', '#ed h2', 'formatBlock', 'p');
    expect(r.html).toBe('<p style="text-align: center;">one</p>');
    r = await run(page, '<p>one</p>', '#ed p', 'formatBlock', '<H3>');
    expect(r.html).toBe('<h3>one</h3>');
    expect(r.heading).toBe('h3');
    r = await run(page, '<ul><li>a</li></ul>', '#ed li', 'formatBlock', 'h2');
    expect(r.html).toBe('<ul><li>a</li></ul>');
  });

  test('code block → paragraphs: one paragraph per line (Chrome made <pre><p>…</p>…</pre>)', async ({ page }) => {
    await make(page, '<p>x</p>');
    let r = await run(page, '<pre>one\ntwo</pre>', '#ed pre', 'formatBlock', 'p');
    expect(r.html).toBe('<p>one</p><p>two</p>');
    r = await run(page, '<pre>a<br>b<br>c</pre>', '#ed pre', 'formatBlock', 'h4');
    expect(r.html).toBe('<h4>a</h4><h4>b</h4><h4>c</h4>');
    r = await run(page, '<p>one</p><p>two</p>', [0, 5], 'formatBlock', 'pre');
    expect(r.html).toBe('<pre>one<br>two</pre>');
    expect(r.sel).toBe('onetw'); // the same characters stay selected
  });

  test('quote: paragraphs are wrapped and stay paragraphs; Paragraph takes them out again', async ({ page }) => {
    await make(page, '<p>x</p>');
    let r = await run(page, '<p>one</p><p>two</p><p>three</p>', [0, 6], 'formatBlock', 'blockquote');
    expect(r.html).toBe('<blockquote><p>one</p><p>two</p></blockquote><p>three</p>');
    expect(r.heading).toBe('blockquote');
    r = await run(page, '<blockquote><p>one</p><p>two</p><p>three</p></blockquote>', '#ed p:nth-child(2)', 'formatBlock', 'p');
    expect(r.html).toBe('<blockquote><p>one</p></blockquote><p>two</p><blockquote><p>three</p></blockquote>');
    expect(r.heading).toBe('p');
    r = await run(page, '<blockquote><p>one</p></blockquote>', '#ed p', 'formatBlock', 'p');
    expect(r.html).toBe('<p>one</p>');
  });

  test('block format is one undo step; an unknown format changes nothing', async ({ page }) => {
    await make(page, '<pre>one\ntwo</pre>');
    await caret(page, '#ed pre', 1);
    await exec(page, 'formatBlock', 'p');
    await page.evaluate(() => window.editor.undo());
    expect(await html(page)).toBe('<pre>one\ntwo</pre>');
    expect(await page.evaluate(() => window.editor.execCmd('formatBlock', 'marquee'))).toBe(false);
    expect(await page.evaluate(() => window.editor.checkSelectionState().canUndo)).toBe(false);
  });
});

test.describe('1.5.0: tables (#31)', () => {
  const ed = (page, fn, ...args) => page.evaluate(([f, a]) => window.editor[f](...a), [fn, args]);
  const inCell = (page, r, c, table = 0) => page.evaluate(([row, col, t]) => {
    const tb = document.querySelectorAll('#ed table')[t];
    const rows = [...tb.querySelectorAll(':scope > * > tr')];
    const cell = rows[row].children[col];
    document.getElementById('ed').focus();
    const rg = document.createRange(); rg.selectNodeContents(cell); rg.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(rg);
  }, [r, c, table]);
  const selectCells = (page, a, b) => page.evaluate(([[r0, c0], [r1, c1]]) => {
    const rows = [...document.querySelectorAll('#ed table > * > tr')];
    const x = rows[r0].children[c0], y = rows[r1].children[c1];
    document.getElementById('ed').focus();
    const rg = document.createRange(); rg.setStart(x, 0); rg.setEnd(y, y.childNodes.length);
    const s = getSelection(); s.removeAllRanges(); s.addRange(rg);
  }, [a, b]);
  const shape = (page) => page.evaluate(() => [...document.querySelectorAll('#ed table > * > tr')].map((tr) =>
    [...tr.children].map((c) => c.tagName.toLowerCase() + (c.colSpan > 1 ? ':c' + c.colSpan : '') + (c.rowSpan > 1 ? ':r' + c.rowSpan : '') + (c.textContent ? '=' + c.textContent : '')).join(' ')));
  const st = (page) => page.evaluate(() => window.editor.checkSelectionState().table);
  const T = (rows) => '<table style="border-collapse: collapse; width: 100%;"><tbody>' + rows.map((r) => '<tr>' + r.map((x) => '<td>' + x + '</td>').join('') + '</tr>').join('') + '</tbody></table>';

  test('insert: 3 × 3 with a header row and borders, as its own block; caret in the first cell', async ({ page }) => {
    await make(page, '<p>before</p>');
    await caret(page, '#ed p', 6);
    expect(await ed(page, 'insertTable', {})).toBe(true);
    const out = await html(page);
    expect(out).toMatch(/^<p>before<\/p><table style="border-collapse: collapse; width: 100%;"><thead><tr><th /);
    expect(await page.evaluate(() => { const th = document.querySelector('#ed th'); return [th.getAttribute('scope'), getComputedStyle(th).borderTopStyle, th.style.padding]; })).toEqual(['col', 'solid', '6px 8px']);
    expect(await shape(page)).toEqual(['th th th', 'td td td', 'td td td']);
    expect(out).toMatch(/<\/table><p><br><\/p>$/); // a paragraph after it to continue writing
    expect(await st(page)).toMatchObject({ rows: 3, cols: 3, row: 0, col: 0, headerRow: true, headerColumn: false, borders: true, width: 100 });
    await page.evaluate(() => window.editor.undo());
    expect(await html(page)).toBe('<p>before</p>');
  });

  test('insert: size, no header, no borders; limits; not inside another table', async ({ page }) => {
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await ed(page, 'insertTable', { rows: 2, cols: 4, headerRow: false, borders: false });
    expect(await shape(page)).toEqual(['td td td td', 'td td td td']);
    expect(await page.evaluate(() => document.querySelector('#ed td').style.borderTopStyle)).toBe('');
    expect(await ed(page, 'insertTable', {})).toBe(false); // caret is in a cell
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await ed(page, 'insertTable', { rows: 999, cols: 999, headerRow: false });
    expect(await st(page)).toMatchObject({ rows: 50, cols: 20 });
  });

  test('rows and columns: insert around, delete; merged cells grow instead of being split', async ({ page }) => {
    await make(page, T([['a', 'b'], ['c', 'd']]));
    await inCell(page, 0, 0);
    await ed(page, 'insertTableRow', 'below');
    expect(await shape(page)).toEqual(['td=a td=b', 'td td', 'td=c td=d']);
    await ed(page, 'insertTableColumn', 'right');
    expect(await shape(page)).toEqual(['td=a td td=b', 'td td td', 'td=c td td=d']);
    await inCell(page, 1, 1);
    await ed(page, 'deleteTableRow');
    await ed(page, 'deleteTableColumn');
    expect(await shape(page)).toEqual(['td=a td=b', 'td=c td=d']);
    // A merged cell spanning two rows: inserting a row between them extends it.
    await make(page, '<table><tbody><tr><td rowspan="2">m</td><td>b</td></tr><tr><td>d</td></tr></tbody></table>');
    await inCell(page, 0, 1);
    await ed(page, 'insertTableRow', 'below');
    expect(await shape(page)).toEqual(['td:r3=m td=b', 'td', 'td=d']);
  });

  test('deleting the last row or column deletes the table', async ({ page }) => {
    await make(page, '<p>a</p>' + T([['x']]) + '<p>b</p>');
    await inCell(page, 0, 0);
    await ed(page, 'deleteTableRow');
    expect(await html(page)).toBe('<p>a</p><p>b</p>');
  });

  test('merge a rectangle (contents joined), split back; not across the header row', async ({ page }) => {
    await make(page, T([['a', 'b', 'c'], ['d', 'e', 'f']]));
    await selectCells(page, [0, 0], [1, 1]);
    expect((await st(page)).canMerge).toBe(true);
    await ed(page, 'mergeTableCells');
    expect(await shape(page)).toEqual(['td:c2:r2=abde td=c', 'td=f']);
    expect(await page.evaluate(() => document.querySelector('#ed td').innerHTML)).toBe('a<br>b<br>d<br>e');
    expect((await st(page)).canSplit).toBe(true);
    await ed(page, 'splitTableCell');
    expect(await shape(page)).toEqual(['td=abde td td=c', 'td td td=f']);
    await make(page, '<table><thead><tr><th>h</th></tr></thead><tbody><tr><td>b</td></tr></tbody></table>');
    await selectCells(page, [0, 0], [1, 0]);
    expect(await ed(page, 'mergeTableCells')).toBe(false);
  });

  test('a selection that cuts through a merged cell grows to include it', async ({ page }) => {
    await make(page, '<table><tbody><tr><td colspan="2">wide</td><td>c</td></tr><tr><td>d</td><td>e</td><td>f</td></tr></tbody></table>');
    await selectCells(page, [1, 1], [1, 2]); // e, f
    await page.evaluate(() => window.selectChars(5, 6)); // "e" only, then grow selection to "c"
    await selectCells(page, [0, 1], [1, 1]); // c .. e: the wide cell's column 1 is inside
    await ed(page, 'mergeTableCells');
    // Everything merged: the second row is wholly covered, so it is removed; columns are kept.
    expect(await shape(page)).toEqual(['td:c3=widecdef']);
  });

  test('header row and header column toggle (th scope col / row)', async ({ page }) => {
    await make(page, T([['a', 'b'], ['c', 'd']]));
    await inCell(page, 0, 0);
    await ed(page, 'toggleTableHeaderRow');
    expect(await page.evaluate(() => document.querySelector('#ed thead').outerHTML)).toBe('<thead><tr><th scope="col">a</th><th scope="col">b</th></tr></thead>');
    await ed(page, 'toggleTableHeaderColumn');
    expect(await shape(page)).toEqual(['th=a th=b', 'th=c td=d']);
    expect(await page.evaluate(() => document.querySelector('#ed tbody th').getAttribute('scope'))).toBe('row');
    expect(await st(page)).toMatchObject({ headerRow: true, headerColumn: true });
    await ed(page, 'toggleTableHeaderRow');
    await ed(page, 'toggleTableHeaderColumn');
    expect(await shape(page)).toEqual(['td=a td=b', 'td=c td=d']);
    expect(await page.evaluate(() => document.querySelector('#ed thead'))).toBeNull();
  });

  test('caption, borders, width, cell background and alignment are saved in the HTML', async ({ page }) => {
    await make(page, T([['a', 'b'], ['c', 'd']]));
    await inCell(page, 0, 0);
    await ed(page, 'toggleTableCaption');
    await page.keyboard.type('Sales');
    await inCell(page, 0, 0);
    await ed(page, 'setTableBorders', true);
    await ed(page, 'setTableWidth', 75);
    await selectCells(page, [0, 0], [0, 1]);
    await ed(page, 'setTableCellBackground', '#fff2cc');
    await ed(page, 'setTableCellAlignment', 'center', 'middle');
    const saved = await page.evaluate(() => window.editor.getHTML());
    expect(saved).toContain('<caption>Sales</caption>');
    expect(saved).toContain('width: 75%');
    expect(saved).toMatch(/<td style="[^"]*border-[^"]*background-color: rgb\(255, 242, 204\)[^"]*text-align: center; vertical-align: middle;"/);
    await make(page, saved); // round trip
    expect(await page.evaluate(() => window.editor.getHTML())).toBe(saved);
    await inCell(page, 0, 0);
    expect(await st(page)).toMatchObject({ caption: true, borders: true, width: 75, cell: { align: 'center', valign: 'middle' } });
  });

  test('column widths (keyboard alternative to dragging) and row height', async ({ page }) => {
    await make(page, T([['a', 'b'], ['c', 'd']]));
    await inCell(page, 0, 0);
    await ed(page, 'resizeTableColumn', 20);
    // Starting widths are measured from the rendered table (about 50 / 50).
    const widths = await page.evaluate(() => [...document.querySelectorAll('#ed col')].map((c) => parseFloat(c.style.width)));
    expect(widths[0] + widths[1]).toBeCloseTo(100, 0);
    expect(widths[0] - widths[1]).toBeGreaterThan(36);
    await ed(page, 'setTableRowHeight', 60);
    expect(await page.evaluate(() => document.querySelector('#ed tr').style.height)).toBe('60px');
    expect(await page.evaluate(() => window.editor.getHTML())).toMatch(/<colgroup><col style="width: [\d.]+%;"><col style="width: [\d.]+%;"><\/colgroup>/);
  });

  test('mouse: dragging a column edge resizes the columns; one undo step', async ({ page }) => {
    await make(page, T([['aaaa', 'bbbb'], ['c', 'd']]));
    const box = await page.locator('#ed td').first().boundingBox();
    await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 60, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    const [w, tableWidth] = await page.evaluate(() => [parseFloat(document.querySelector('#ed col').style.width), document.querySelector('#ed table').getBoundingClientRect().width]);
    expect(w).toBeGreaterThan(50 + (35 / tableWidth) * 100); // moved ~61px of the table's width (widths are rounded)
    await page.evaluate(() => window.editor.undo());
    expect(await page.evaluate(() => document.querySelector('#ed colgroup'))).toBeNull();
  });

  test('Tab / Shift+Tab move between cells; Tab in the last cell adds a row', async ({ page }) => {
    await make(page, T([['a', 'b'], ['c', 'd']]));
    await inCell(page, 0, 0);
    await page.keyboard.press('Tab');
    await page.keyboard.type('1');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.type('0');
    await inCell(page, 1, 1);
    await page.keyboard.press('Tab');
    await page.keyboard.type('new');
    expect(await shape(page)).toEqual(['td=0a td=1b', 'td=c td=d', 'td=new td']);
  });

  test('pasted / loaded tables: huge spans and bad scope values are removed', async ({ page }) => {
    await make(page, '<table><tbody><tr><td colspan="1000" rowspan="3" scope="evil">x</td></tr></tbody></table>');
    expect(await page.evaluate(() => window.editor.getHTML())).toBe('<table><tbody><tr><td rowspan="3">x</td></tr></tbody></table>');
  });

  test('disabled editor: table commands change nothing', async ({ page }) => {
    await make(page, T([['a']]));
    await inCell(page, 0, 0);
    await page.evaluate(() => window.editor.setEditable(false));
    for (const f of ['insertTableRow', 'deleteTable', 'toggleTableHeaderRow']) expect(await ed(page, f)).toBe(false);
  });
});

test.describe('1.5.0: images (#32)', () => {
  // Builds an image file in the page. `extra` bytes are appended after the image data.
  const setup = (page, opts = {}) => page.evaluate((o) => {
    window.imageErrors = [];
    window.uploads = [];
    window.editorOptions = { onImageError: (e) => window.imageErrors.push(e.code) };
    if (o.maxEmbeddedImageSize !== undefined) window.editorOptions.maxEmbeddedImageSize = o.maxEmbeddedImageSize;
    if (o.upload) window.editorOptions.onImageUpload = async (file) => {
      window.uploads.push({ name: file.name, type: file.type, size: file.size });
      if (o.upload === 'reject') throw new Error('500');
      return o.upload;
    };
    window.makeImage = async (w, h, type = 'image/png', extra = '') => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#c00'; ctx.fillRect(0, 0, w, h);
      const blob = await new Promise((r) => c.toBlob(r, type, 0.9));
      return new File([blob, extra], 'photo.' + type.slice(6), { type });
    };
    window.bytesOf = async (src) => { const b = await (await fetch(src)).arrayBuffer(); return new TextDecoder('latin1').decode(b); };
    return true;
  }, opts);
  const errors = (page) => page.evaluate(() => window.imageErrors);
  const img = (page) => page.evaluate(() => { const i = document.querySelector('#ed img'); return i && { src: i.getAttribute('src').slice(0, 30), style: i.getAttribute('style'), alt: i.getAttribute('alt') }; });

  test('a file is re-encoded: bytes hidden after the image are gone; kept in the HTML as a data: URL', async ({ page }) => {
    await setup(page);
    await make(page, '<p>ab</p>');
    await caret(page, '#ed p', 1);
    expect(await page.evaluate(async () => window.editor.insertImageFile(await window.makeImage(40, 30, 'image/png', '<script>alert(1)</script>'), 'Red box'))).toBe(true);
    expect(await img(page)).toEqual({ src: 'data:image/png;base64,iVBORw0K', style: null, alt: 'Red box' });
    expect(await page.evaluate(async () => (await window.bytesOf(document.querySelector('#ed img').src)).includes('script'))).toBe(false);
    expect(await page.evaluate(() => document.querySelector('#ed p').innerHTML)).toMatch(/^a<img [^>]+>b$/);
    await page.evaluate(() => window.editor.undo());
    expect(await html(page)).toBe('<p>ab</p>');
  });

  test('refused: SVG, HTML named .png, huge pixel count (checked before decoding), too big to embed', async ({ page }) => {
    await setup(page, { maxEmbeddedImageSize: 2000 });
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    const results = await page.evaluate(async () => {
      const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'], 'a.svg', { type: 'image/svg+xml' });
      const fake = new File(['<html><script>alert(1)</script>'], 'a.png', { type: 'image/png' });
      // A real PNG header claiming 100000 × 100000 pixels (a "decompression bomb").
      const bomb = new Uint8Array(64); bomb.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 1, 0x86, 0xa0, 0, 1, 0x86, 0xa0]);
      const big = await window.makeImage(600, 600, 'image/jpeg');
      const out = [];
      for (const f of [svg, fake, new File([bomb], 'b.png'), big]) out.push(await window.editor.insertImageFile(f));
      return out;
    });
    expect(results).toEqual([false, false, false, false]);
    expect(await errors(page)).toEqual(['type', 'type', 'dimensions', 'embed-size']);
    expect(await html(page)).toBe('<p>x</p>');
  });

  test('upload callback: gets the cleaned file; its URL is used; bad URLs and failures are reported', async ({ page }) => {
    await setup(page, { upload: '/uploads/a.jpg' });
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await page.evaluate(async () => window.editor.insertImageFile(await window.makeImage(30, 30, 'image/jpeg')));
    expect(await page.evaluate(() => window.uploads)).toEqual([{ name: 'photo.jpg', type: 'image/jpeg', size: expect.any(Number) }]);
    expect(await page.evaluate(() => window.editor.getHTML())).toBe('<p>x<img src="/uploads/a.jpg" alt=""></p>');
    for (const [upload, code] of [['javascript:alert(1)', 'url'], ['//evil.example/x.png', 'url'], ['data:image/png;base64,AAAA', 'url'], ['reject', 'upload']]) {
      await setup(page, { upload });
      await make(page, '<p>x</p>');
      await caret(page, '#ed p', 1);
      expect(await page.evaluate(async () => window.editor.insertImageFile(await window.makeImage(10, 10)))).toBe(false);
      expect(await errors(page)).toEqual([code]);
    }
  });

  test('wider than the text: saved at 100% width; width, alignment and alt text; saved and reloaded', async ({ page }) => {
    await setup(page);
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await page.evaluate(async () => window.editor.insertImageFile(await window.makeImage(1900, 20)));
    expect((await img(page)).style).toBe('width: 100%;');
    expect(await page.evaluate(() => window.editor.checkSelectionState().image)).toEqual({ alt: '', width: 100, align: 'inline', embedded: true });
    await page.evaluate(() => { window.editor.setImageWidth(40); window.editor.setImageAlign('right'); window.editor.setImageAlt('  A  red\nbar '); });
    const saved = await page.evaluate(() => window.editor.getHTML());
    expect(saved).toMatch(/<img src="data:image\/png;base64,[^"]+" alt="A red bar" style="width: 40%; float: right; margin-left: 1em; margin-bottom: 0.5em;">/);
    expect(saved).not.toContain('ae-img-selected');
    await make(page, saved);
    expect(await page.evaluate(() => window.editor.getHTML())).toBe(saved);
    await page.locator('#ed img').click();
    await page.evaluate(() => window.editor.setImageAlign('center'));
    expect((await img(page)).style).toBe('width: 40%; display: block; margin-left: auto; margin-right: auto;');
    expect(await page.evaluate(() => window.editor.checkSelectionState().image.align)).toBe('center');
    await page.evaluate(() => window.editor.deleteImage());
    expect(await html(page)).toBe('<p>x</p>');
  });

  test('insertImage by URL: https and site paths only', async ({ page }) => {
    await setup(page);
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    for (const bad of ['javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', '//evil.example/a.png', 'http:/x']) {
      expect(await page.evaluate((u) => window.editor.insertImage(u), bad)).toBe(false);
    }
    expect(await page.evaluate(() => window.editor.insertImage('https://example.com/a.png', 'A'))).toBe(true);
    expect(await page.evaluate(() => window.editor.getHTML())).toBe('<p>x<img src="https://example.com/a.png" alt="A"></p>');
  });

  test('paste: an image file goes through the checks; data: images in pasted HTML too (SVG removed)', async ({ page }) => {
    await skipWithoutSyntheticPaste(page);
    await setup(page);
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await page.evaluate(async () => {
      const dt = new DataTransfer();
      dt.items.add(await window.makeImage(20, 20, 'image/png', 'TRAILER'));
      document.getElementById('ed').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('#ed img').length)).toBe(1);
    expect(await page.evaluate(async () => (await window.bytesOf(document.querySelector('#ed img').src)).includes('TRAILER'))).toBe(false);
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await page.evaluate(async () => {
      const png = await window.makeImage(10, 10, 'image/png', 'TRAILER');
      const url = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(png); });
      const dt = new DataTransfer();
      dt.setData('text/html', `<p>pasted <img src="${url}"> and <img src="data:image/svg+xml;base64,PHN2Zz4="></p>`);
      dt.setData('text/plain', 'pasted and');
      document.getElementById('ed').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect.poll(() => page.evaluate(() => document.querySelector('#ed').textContent)).toContain('pasted');
    expect(await page.evaluate(() => document.querySelectorAll('#ed img').length)).toBe(1);
    expect(await page.evaluate(async () => (await window.bytesOf(document.querySelector('#ed img').src)).includes('TRAILER'))).toBe(false);
    expect(await errors(page)).toEqual(['type']);
  });

  test('drop from outside: HTML is cleaned (no scripts); files go through the checks', async ({ page }) => {
    await setup(page);
    await make(page, '<p>one</p><p>two</p>');
    const box = await page.locator('#ed p').nth(1).boundingBox();
    await page.evaluate(async ([x, y]) => {
      const dt = new DataTransfer();
      dt.setData('text/html', '<b onmouseover="alert(1)">bold</b><img src="x" onerror="alert(1)"><script>alert(1)</script>');
      dt.setData('text/plain', 'bold');
      document.getElementById('ed').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    }, [box.x + box.width - 1, box.y + box.height / 2]);
    await expect.poll(() => html(page)).toBe('<p>one</p><p>two<b>bold</b></p>');
    await page.evaluate(async ([x, y]) => {
      const dt = new DataTransfer();
      dt.items.add(new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' }));
      dt.items.add(await window.makeImage(10, 10));
      document.getElementById('ed').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    }, [box.x + 2, box.y + box.height / 2]);
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('#ed img').length)).toBe(1);
    expect(await errors(page)).toEqual(['type']);
  });

  test('mouse: click selects; dragging moves it (one undo step); the corner handle resizes it', async ({ page }) => {
    await setup(page);
    await make(page, '<p>first line of text</p><p>second</p>');
    await caret(page, '#ed p', 5);
    await page.evaluate(async () => window.editor.insertImageFile(await window.makeImage(60, 40)));
    await page.locator('#ed').click({ position: { x: 5, y: 5 } }); // deselect
    const imgBox = await page.locator('#ed img').boundingBox();
    const target = await page.locator('#ed p').nth(1).boundingBox();
    await page.mouse.move(imgBox.x + 10, imgBox.y + 10);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width - 2, target.y + target.height / 2, { steps: 6 });
    await page.mouse.up();
    expect(await page.evaluate(() => [...document.querySelectorAll('#ed p')].map((p) => p.querySelectorAll('img').length))).toEqual([0, 1]);
    expect(await page.evaluate(() => document.querySelector('#ed img').classList.contains('ae-img-selected'))).toBe(true);
    await page.evaluate(() => window.editor.undo());
    expect(await page.evaluate(() => [...document.querySelectorAll('#ed p')].map((p) => p.querySelectorAll('img').length))).toEqual([1, 0]);
    // Resize from the bottom-right handle.
    await page.locator('#ed img').click();
    const handle = page.locator('.ae-img-handle-se');
    await expect(handle).toBeVisible();
    const h = await handle.boundingBox();
    await page.mouse.move(h.x + 5, h.y + 5);
    await page.mouse.down();
    await page.mouse.move(h.x + 105, h.y + 5, { steps: 4 });
    await page.mouse.up();
    const w = await page.evaluate(() => window.editor.checkSelectionState().image.width);
    expect(w).toBeGreaterThan(5);
    expect(await page.evaluate(() => document.querySelector('#ed img').getBoundingClientRect().width)).toBeGreaterThan(150);
  });
});

test.describe('1.5.0: maxLength / maxWords (#17)', () => {
  const setup = (page, opts) => page.evaluate((o) => {
    window.limitHits = [];
    window.editorOptions = { ...o, onLimitReached: (i) => window.limitHits.push(`${i.limit}:${i.attempted}`) };
    return true;
  }, opts);
  const hits = (page) => page.evaluate(() => window.limitHits);
  const text = (page) => page.evaluate(() => document.getElementById('ed').innerText.trim());

  test('typing stops at maxLength; deleting still works', async ({ page }) => {
    await setup(page, { maxLength: 5 });
    await make(page, '<p>abc</p>');
    await caret(page, '#ed p', 3);
    await page.keyboard.type('defg');
    expect(await text(page)).toBe('abcde');
    expect(await hits(page)).toEqual(['maxLength:6', 'maxLength:6']);
    await page.keyboard.press('Backspace');
    await page.keyboard.type('X');
    expect(await text(page)).toBe('abcdX');
    expect(await page.evaluate(() => window.changes.at(-1))).toBe('<p>abcdX</p>');
  });

  test('a paste that would go over is refused whole; the caret stays where it was', async ({ page }) => {
    await skipWithoutSyntheticPaste(page);
    await setup(page, { maxLength: 10 });
    await make(page, '<p>hello</p>');
    await caret(page, '#ed p', 2);
    const before = await page.evaluate(() => window.changes.length);
    await page.evaluate(() => {
      const dt = new DataTransfer(); dt.setData('text/plain', 'a long pasted text');
      document.getElementById('ed').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    expect(await html(page)).toBe('<p>hello</p>');
    expect(await page.evaluate(() => window.changes.length)).toBe(before); // no onChange
    expect(await hits(page)).toEqual(['maxLength:23']);
    await page.keyboard.type('!');
    expect(await text(page)).toBe('he!llo');
    // A paste that fits is fine.
    await page.evaluate(() => {
      const dt = new DataTransfer(); dt.setData('text/plain', 'abc');
      document.getElementById('ed').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    expect(await text(page)).toBe('he!abcllo');
    await page.evaluate(() => window.editor.undo());
    expect(await text(page)).toBe('he!llo');
  });

  test('maxWords: a new word past the limit is refused; longer words are fine', async ({ page }) => {
    await setup(page, { maxWords: 2 });
    await make(page, '<p>one two</p>');
    await caret(page, '#ed p', 7);
    await page.keyboard.type('s th');
    expect(await text(page)).toBe('one twos');
    expect((await hits(page))[0]).toBe('maxWords:3');
  });

  test('content set by the app may be over the limit: reported, and only shortening edits are allowed', async ({ page }) => {
    await setup(page, { maxLength: 3 });
    await make(page, '<p>abcdef</p>');
    expect(await page.evaluate(() => window.editor.getLimitErrors())).toEqual({ maxLength: { max: 3, actual: 6 } });
    await caret(page, '#ed p', 6);
    await page.keyboard.type('g');
    expect(await text(page)).toBe('abcdef');
    await page.keyboard.press('Backspace');
    expect(await text(page)).toBe('abcde');
    await page.evaluate(() => window.editor.setLimits({ maxLength: null }));
    expect(await page.evaluate(() => window.editor.getLimitErrors())).toEqual({});
    await page.keyboard.type('XY');
    expect(await text(page)).toBe('abcdeXY');
  });
});

test.describe('1.5.0: paste modes and options (#16)', () => {
  const SOURCE = '<p style="color: rgb(32, 33, 36); font-family: Arial; font-size: 16px;"><b>Bold</b> and <span style="color: rgb(220, 38, 38);">red</span></p>';
  const paste = (page, h, t) => page.evaluate(([h, t]) => {
    const dt = new DataTransfer(); if (h) dt.setData('text/html', h); dt.setData('text/plain', t);
    document.getElementById('ed').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [h, t]);
  const bar = (page) => page.getByRole('group', { name: 'Paste options' });

  test('the options redo the paste: keep formatting / clean / plain text, one undo step', async ({ page }) => {
    await skipWithoutSyntheticPaste(page);
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await paste(page, SOURCE, 'Bold and red');
    const clean = await html(page);
    expect(clean).toContain('<b>Bold</b>');
    expect(clean).not.toContain('Arial');
    await expect(bar(page)).toBeVisible();
    await expect(bar(page).getByRole('button', { name: 'Clean' })).toHaveAttribute('aria-pressed', 'true');
    await bar(page).getByRole('button', { name: 'Keep formatting' }).click();
    expect(await html(page)).toContain('Arial');
    await bar(page).getByRole('button', { name: 'Plain text' }).click();
    expect(await page.evaluate(() => window.editor.getHTML())).toBe('<p>xBold and red</p>');
    await page.keyboard.type('!'); // typing continues after the paste; the options go away
    await expect(bar(page)).toBeHidden();
    expect(await page.evaluate(() => window.editor.repaste('keep'))).toBe(false);
    await page.evaluate(() => window.editor.undo());
    await page.evaluate(() => window.editor.undo());
    expect(await html(page)).toBe('<p>x</p>');
  });

  test('pasteMode plain / keep; no options with showPasteOptions false or for plain text', async ({ page }) => {
    await skipWithoutSyntheticPaste(page);
    await page.evaluate(() => { window.editorOptions = { pasteMode: 'plain' }; });
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await paste(page, SOURCE, 'Bold and red');
    expect(await page.evaluate(() => window.editor.getHTML())).toBe('<p>xBold and red</p>');
    await expect(bar(page)).toBeHidden();
    await page.evaluate(() => { window.editorOptions = { pasteMode: 'keep', showPasteOptions: false }; });
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await paste(page, SOURCE, 'Bold and red');
    expect(await html(page)).toContain('color: rgb(220, 38, 38)');
    expect(await html(page)).toContain('Arial');
    await expect(bar(page)).toBeHidden();
  });

  test('Escape hides the options', async ({ page }) => {
    await skipWithoutSyntheticPaste(page);
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await paste(page, SOURCE, 'Bold and red');
    await expect(bar(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(bar(page)).toBeHidden();
  });
});

test.describe('1.5.0 audit: imageOrigins', () => {
  test('dropped images from other sites are removed; insertImage and upload URLs are checked', async ({ page }) => {
    await page.evaluate(() => { window.editorOptions = { imageOrigins: ['https://cdn.example.com/'], onImageError: () => {} }; });
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    const box = await page.locator('#ed p').boundingBox();
    await page.evaluate(([x, y]) => {
      const dt = new DataTransfer();
      dt.setData('text/html', '<p>a<img src="https://tracker.example/p.gif">b<img src="https://cdn.example.com/ok.png">c<img src="/local.png"></p>');
      dt.setData('text/plain', 'abc');
      document.getElementById('ed').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    }, [box.x + box.width - 1, box.y + box.height / 2]);
    await expect.poll(() => page.evaluate(() => document.getElementById('ed').textContent)).toContain('abc');
    const out = await page.evaluate(() => window.editor.getHTML());
    expect(out).not.toContain('tracker.example');
    expect(out).toContain('https://cdn.example.com/ok.png');
    expect(out).toContain('/local.png');
    expect(await page.evaluate(() => window.editor.insertImage('https://other.example/a.png'))).toBe(false);
    expect(await page.evaluate(() => window.editor.insertImage('https://cdn.example.com/b.png'))).toBe(true);
  });
});

test.describe('1.5.0 review: regressions and edge cases', () => {
  const setupImages = (page, opts = {}) => page.evaluate((o) => {
    window.imageErrors = [];
    window.editorOptions = { onImageError: (e) => window.imageErrors.push(e.code) };
    if (o.failSecondUpload) {
      let n = 0;
      window.editorOptions.onImageUpload = async () => { n++; if (n === 2) throw new Error('500'); return `/u/${n}.png`; };
    }
    window.makeImage = async (w, h, color = '#c00') => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d'); ctx.fillStyle = color; ctx.fillRect(0, 0, w, h);
      return new File([await new Promise((r) => c.toBlob(r))], 'i.png', { type: 'image/png' });
    };
    return true;
  }, opts);
  const shape = (page) => page.evaluate(() => [...document.querySelectorAll('#ed table > * > tr')].map((tr) =>
    [...tr.children].map((c) => c.textContent + (c.colSpan > 1 ? ':c' + c.colSpan : '') + (c.rowSpan > 1 ? ':r' + c.rowSpan : '')).join(' ')));
  const inCell = (page, text) => page.evaluate((t) => {
    const cell = [...document.querySelectorAll('#ed td, #ed th')].find((c) => c.textContent === t);
    document.getElementById('ed').focus();
    const r = document.createRange(); r.selectNodeContents(cell); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }, text);
  const selectCells = (page, a, b) => page.evaluate(([a, b]) => {
    const cells = [...document.querySelectorAll('#ed td, #ed th')];
    const x = cells.find((c) => c.textContent === a), y = cells.find((c) => c.textContent === b);
    document.getElementById('ed').focus();
    const r = document.createRange(); r.setStart(x, 0); r.setEnd(y, y.childNodes.length);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }, [a, b]);

  test('several image files at once: all are added, in order, where the caret was', async ({ page }) => {
    await setupImages(page);
    await make(page, '<p>ab</p>');
    await caret(page, '#ed p', 1);
    const added = await page.evaluate(async () => window.editor.insertImageFiles([
      await window.makeImage(10, 10, '#f00'), await window.makeImage(11, 10, '#0f0'), await window.makeImage(12, 10, '#00f')]));
    expect(added).toBe(3);
    expect(await page.evaluate(() => [...document.querySelectorAll('#ed img')].map((i) => i.naturalWidth || i.complete && 0))).toHaveLength(3);
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('#ed img')].map((i) => i.naturalWidth))).toEqual([10, 11, 12]);
    expect(await page.evaluate(() => document.querySelector('#ed p').textContent)).toBe('ab');
    expect(await page.evaluate(() => document.querySelector('#ed p').innerHTML.replace(/<img[^>]*>/g, 'I'))).toBe('aIIIb');
  });

  test('a failed upload in the middle: the others are still added, the failure is reported', async ({ page }) => {
    await setupImages(page, { failSecondUpload: true });
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    const added = await page.evaluate(async () => window.editor.insertImageFiles([await window.makeImage(5, 5), await window.makeImage(5, 5), await window.makeImage(5, 5)]));
    expect(added).toBe(2);
    expect(await page.evaluate(() => window.editor.getHTML())).toBe('<p>x<img src="/u/1.png" alt=""><img src="/u/3.png" alt=""></p>');
    expect(await page.evaluate(() => window.imageErrors)).toEqual(['upload']);
  });

  test('malformed and truncated image headers are refused without errors', async ({ page }) => {
    await setupImages(page);
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    const results = await page.evaluate(async () => {
      const files = [
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), // PNG signature only
        new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), // JPEG without a frame header
        new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff, 0, 0, 0, 0, 0, 0]), // JPEG segment length past the end
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x41, 0x42, 0x43, 0x44, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), // WebP, unknown chunk
        new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0]), // GIF, 0 × 0
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 10, 0, 0, 0, 10, 8, 6, 0, 0, 0]), // PNG header, no image data
        new Uint8Array(0),
      ];
      const out = [];
      for (const b of files) out.push(await window.editor.insertImageFile(new File([b], 'x.png', { type: 'image/png' })));
      return out;
    });
    expect(results).toEqual([false, false, false, false, false, false, false]);
    expect(await page.evaluate(() => window.imageErrors)).toEqual(['decode', 'decode', 'decode', 'decode', 'decode', 'decode', 'type']);
    expect(await html(page)).toBe('<p>x</p>');
  });

  test('paste with an image file and HTML: text wins over the file; an image-only copy uses the file', async ({ page }) => {
    await skipWithoutSyntheticPaste(page);
    await setupImages(page);
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    const pasteBoth = (h) => page.evaluate(async (h) => {
      const dt = new DataTransfer();
      dt.items.add(await window.makeImage(8, 8));
      dt.setData('text/html', h);
      dt.setData('text/plain', 'text');
      document.getElementById('ed').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, h);
    await pasteBoth('<p><b>Some text</b></p>');
    expect(await page.evaluate(() => document.getElementById('ed').innerHTML)).toContain('<b>Some text</b>');
    expect(await page.evaluate(() => document.querySelectorAll('#ed img').length)).toBe(0);
    await pasteBoth('<img src="https://example.com/copied.png">');
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('#ed img').length)).toBe(1);
    expect(await page.evaluate(() => document.querySelector('#ed img').getAttribute('src'))).toMatch(/^data:image\/png;base64,/);
  });

  test('merge a rectangle that already contains merged cells', async ({ page }) => {
    await make(page, '<table><tbody><tr><td rowspan="2">A</td><td>B</td><td>C</td></tr><tr><td colspan="2">D</td></tr><tr><td>E</td><td>F</td><td>G</td></tr></tbody></table>');
    await selectCells(page, 'A', 'F');
    await page.evaluate(() => window.editor.mergeTableCells());
    // D (two columns wide) sticks out of A..F, so the rectangle grows to C and G: all of it.
    // Rows wholly covered by the merged cell are removed.
    expect(await shape(page)).toEqual(['ABCDEFG:c3']);
    await page.evaluate(() => window.editor.undo());
    expect(await shape(page)).toEqual(['A:r2 B C', 'D:c2', 'E F G']);
  });

  test('deleting rows that contain merged cells: spans shrink, a merged cell starting there moves down', async ({ page }) => {
    const T = '<table><tbody><tr><td rowspan="3">M</td><td>a</td></tr><tr><td>b</td></tr><tr><td>c</td></tr><tr><td>x</td><td>y</td></tr></tbody></table>';
    await make(page, T);
    await inCell(page, 'b');
    await page.evaluate(() => window.editor.deleteTableRow());
    expect(await shape(page)).toEqual(['M:r2 a', 'c', 'x y']);
    await make(page, T);
    await inCell(page, 'a'); // the row where M starts
    await page.evaluate(() => window.editor.deleteTableRow());
    expect(await shape(page)).toEqual(['M:r2 b', 'c', 'x y']);
    await page.evaluate(() => window.editor.undo());
    expect(await shape(page)).toEqual(['M:r3 a', 'b', 'c', 'x y']);
  });

  test('undo / redo after resizing a column (keyboard and mouse)', async ({ page }) => {
    await make(page, '<table><tbody><tr><td>aaaa</td><td>bbbb</td></tr></tbody></table>');
    await inCell(page, 'aaaa');
    await page.evaluate(() => window.editor.resizeTableColumn(10));
    const widths = () => page.evaluate(() => [...document.querySelectorAll('#ed col')].map((c) => c.style.width));
    const after = await widths();
    await page.evaluate(() => window.editor.undo());
    expect(await widths()).toEqual([]);
    await page.evaluate(() => window.editor.redo());
    expect(await widths()).toEqual(after);
    const box = await page.locator('#ed td').first().boundingBox();
    await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 80, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    const dragged = await widths();
    expect(dragged).not.toEqual(after);
    await page.evaluate(() => window.editor.undo());
    expect(await widths()).toEqual(after);
    await page.evaluate(() => window.editor.redo());
    expect(await widths()).toEqual(dragged);
  });

  test('limits: undo / redo around the exact limit', async ({ page }) => {
    await page.evaluate(() => { window.limitHits = []; window.editorOptions = { maxLength: 5, onLimitReached: (i) => window.limitHits.push(i.limit) }; });
    await make(page, '<p>abc</p>');
    await caret(page, '#ed p', 3);
    await page.keyboard.type('de');
    const text = () => page.evaluate(() => document.getElementById('ed').innerText.trim());
    expect(await text()).toBe('abcde');
    await page.evaluate(() => window.editor.undo());
    expect(await text()).toBe('abc');
    await page.evaluate(() => window.editor.redo());
    expect(await text()).toBe('abcde'); // back at the limit: allowed
    await page.keyboard.press('End');
    await page.keyboard.type('f');
    expect(await text()).toBe('abcde');
    expect(await page.evaluate(() => window.limitHits)).toEqual(['maxLength']);
    await page.evaluate(() => window.editor.undo());
    expect(await text()).toBe('abc');
  });
});

test.describe('1.5.0 review 2: configuration hardening and edge cases', () => {
  const shape = (page) => page.evaluate(() => [...document.querySelectorAll('#ed table > * > tr')].map((tr) =>
    [...tr.children].map((c) => c.textContent + (c.colSpan > 1 ? ':c' + c.colSpan : '') + (c.rowSpan > 1 ? ':r' + c.rowSpan : '')).join(' ')));
  const inCell = (page, text) => page.evaluate((t) => {
    const cell = [...document.querySelectorAll('#ed td, #ed th')].find((c) => c.textContent === t);
    document.getElementById('ed').focus();
    const r = document.createRange(); r.selectNodeContents(cell); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }, text);

  test('image limits: NaN, Infinity, 0, negative and non-numbers fall back to the defaults', async ({ page }) => {
    const out = await page.evaluate(() => [NaN, Infinity, -Infinity, 0, -5, '100', null, undefined].map((v) =>
      window.normalizeImageLimits({ maxFileSize: v, maxPixels: v, maxWidth: v })));
    for (const l of out) expect(l).toEqual({ maxFileSize: 10485760, maxPixels: 40000000, maxWidth: 2000 });
    expect(await page.evaluate(() => window.normalizeImageLimits({ maxFileSize: 500, maxPixels: 1000.7, maxWidth: 0.5 })))
      .toEqual({ maxFileSize: 500, maxPixels: 1000, maxWidth: 2000 });
    expect(await page.evaluate(() => [NaN, Infinity, -1, '5', null, undefined, 0, 2048.9].map((v) => window.normalizeEmbeddedImageSize(v))))
      .toEqual([1048576, 1048576, 1048576, 1048576, 1048576, 1048576, 0, 2048]);
  });

  test('a NaN limit does not switch a check off: oversized files and embeds are still refused; NaN width still makes a valid image', async ({ page }) => {
    await page.evaluate(() => {
      window.imageErrors = [];
      window.editorOptions = { imageLimits: { maxFileSize: NaN, maxWidth: NaN }, maxEmbeddedImageSize: NaN, onImageError: (e) => window.imageErrors.push(e.code) };
    });
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    const res = await page.evaluate(async () => {
      const big = new Uint8Array(10 * 1024 * 1024 + 10); big.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const tooBig = await window.editor.insertImageFile(new File([big], 'big.png'));
      const c = document.createElement('canvas'); c.width = 2500; c.height = 4;
      c.getContext('2d').fillRect(0, 0, 2500, 4);
      const wide = await window.editor.insertImageFile(new File([await new Promise((r) => c.toBlob(r))], 'wide.png'));
      const img = document.querySelector('#ed img');
      await img.decode();
      return [tooBig, wide, img.naturalWidth];
    });
    expect(res).toEqual([false, true, 2000]); // default maxWidth applied
    expect(await page.evaluate(() => window.imageErrors)).toEqual(['file-size']);
    await page.evaluate(() => window.editor.setImageOptions({ maxEmbeddedImageSize: 0 }));
    const off = await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 4; c.height = 4;
      return window.editor.insertImageFile(new File([await new Promise((r) => c.toBlob(r))], 'a.png'));
    });
    expect(off).toBe(false);
    expect(await page.evaluate(() => window.imageErrors)).toEqual(['file-size', 'embed-size']);
  });

  test('typing while an upload is pending: the image lands where it was added, the typing is kept', async ({ page }) => {
    await page.evaluate(() => {
      window.editorOptions = { onImageUpload: () => new Promise((resolve) => { window.finishUpload = () => resolve('/u/late.png'); }) };
    });
    await make(page, '<p>start end</p>');
    await caret(page, '#ed p', 5);
    await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 4; c.height = 4;
      window.pending = window.editor.insertImageFile(new File([await new Promise((r) => c.toBlob(r))], 'a.png'));
    });
    await expect.poll(() => page.evaluate(() => typeof window.finishUpload)).toBe('function');
    await page.keyboard.press('End');
    await page.keyboard.type(' typed');
    await page.evaluate(() => { window.finishUpload(); return window.pending; });
    expect(await page.evaluate(() => window.editor.getHTML())).toBe('<p>start<img src="/u/late.png" alt=""> end typed</p>');
  });

  test('deleting columns that cross merged cells: spans shrink; a merged cell starting there moves right', async ({ page }) => {
    const T = '<table><tbody><tr><td colspan="3">W</td><td>a</td></tr><tr><td>b</td><td>c</td><td>d</td><td>e</td></tr></tbody></table>';
    await make(page, T);
    await inCell(page, 'c');
    await page.evaluate(() => window.editor.deleteTableColumn());
    expect(await shape(page)).toEqual(['W:c2 a', 'b d e']);
    await make(page, T);
    await inCell(page, 'b'); // the column where W starts
    await page.evaluate(() => window.editor.deleteTableColumn());
    expect(await shape(page)).toEqual(['W:c2 a', 'c d e']);
    await page.evaluate(() => window.editor.undo());
    expect(await shape(page)).toEqual(['W:c3 a', 'b c d e']);
  });

  test('undo / redo after changing a row height (command and dragging the row edge)', async ({ page }) => {
    await make(page, '<table><tbody><tr><td>a</td></tr><tr><td>b</td></tr></tbody></table>');
    const h = () => page.evaluate(() => document.querySelector('#ed tr').style.height);
    await inCell(page, 'a');
    await page.evaluate(() => window.editor.setTableRowHeight(80));
    expect(await h()).toBe('80px');
    await page.evaluate(() => window.editor.undo());
    expect(await h()).toBe('');
    await page.evaluate(() => window.editor.redo());
    expect(await h()).toBe('80px');
    const box = await page.locator('#ed td').first().boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 40, { steps: 4 });
    await page.mouse.up();
    const dragged = await h();
    expect(parseFloat(dragged)).toBeGreaterThan(100);
    await page.evaluate(() => window.editor.undo());
    expect(await h()).toBe('80px');
    await page.evaluate(() => window.editor.redo());
    expect(await h()).toBe(dragged);
  });

  test('paste text, a table and several images together', async ({ page }) => {
    await skipWithoutSyntheticPaste(page);
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await page.evaluate(async () => {
      const png = async (w) => { const c = document.createElement('canvas'); c.width = w; c.height = 5; c.getContext('2d').fillRect(0, 0, w, 5); return c.toDataURL(); };
      const html = `<p>Intro <b>bold</b></p><table><tbody><tr><td>c1</td><td><img src="${await png(6)}"></td></tr></tbody></table><p>After <img src="${await png(7)}"> <img src="data:image/svg+xml;base64,PHN2Zz4="></p>`;
      const dt = new DataTransfer(); dt.setData('text/html', html); dt.setData('text/plain', 'Intro bold c1 After');
      document.getElementById('ed').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect.poll(() => page.evaluate(() => document.getElementById('ed').textContent)).toContain('After');
    expect(await page.evaluate(() => document.querySelector('#ed b')?.textContent)).toBe('bold');
    expect(await page.evaluate(() => document.querySelector('#ed td')?.textContent)).toBe('c1');
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('#ed img')].map((i) => i.naturalWidth))).toEqual([6, 7]);
    expect(await page.evaluate(() => [...document.querySelectorAll('#ed img')].every((i) => i.src.startsWith('data:image/png')))).toBe(true);
    await page.evaluate(() => window.editor.undo());
    expect(await html(page)).toBe('<p>x</p>');
  });

  test('limits: content above the limit can still be undone back to and redone', async ({ page }) => {
    await page.evaluate(() => { window.editorOptions = { maxLength: 3 }; });
    await make(page, '<p>abcdef</p>');
    const text = () => page.evaluate(() => document.getElementById('ed').innerText.trim());
    await caret(page, '#ed p', 6);
    await page.keyboard.press('Backspace');
    expect(await text()).toBe('abcde');
    await page.evaluate(() => window.editor.undo());
    expect(await text()).toBe('abcdef');
    await page.evaluate(() => window.editor.redo());
    expect(await text()).toBe('abcde');
    await page.keyboard.type('Z'); // still refused: it would add to content over the limit
    expect(await text()).toBe('abcde');
  });
});

test.describe('1.5.2: image frame, table gears, WYSIWYG styles', () => {
  const setupImg = (page) => page.evaluate(() => {
    window.editorOptions = {};
    window.makeImage = async (w, h) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').fillRect(0, 0, w, h);
      return new File([await new Promise((r) => c.toBlob(r))], 'i.png', { type: 'image/png' });
    };
  });
  const imgWidth = (page) => page.evaluate(() => document.querySelector('#ed img').getBoundingClientRect().width);

  test('eight handles, all keeping the proportions: left side, top and a corner resize too', async ({ page }) => {
    await setupImg(page);
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await page.evaluate(async () => window.editor.insertImageFile(await window.makeImage(200, 100)));
    // Centred, so there is room to drag the left handle outwards (Firefox stops the pointer at
    // the window's edge).
    await page.evaluate(() => window.editor.setImageAlign('center'));
    await expect(page.locator('.ae-img-frame .ae-img-handle:visible')).toHaveCount(8);
    const drag = async (dir, dx, dy) => {
      const h = await page.locator(`.ae-img-handle-${dir}`).boundingBox();
      await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
      await page.mouse.down();
      await page.mouse.move(h.x + h.width / 2 + dx, h.y + h.height / 2 + dy, { steps: 4 });
      await page.mouse.up();
    };
    const w0 = await imgWidth(page);
    await drag('w', -60, 0); // left side outwards: wider
    const w1 = await imgWidth(page);
    expect(w1).toBeGreaterThan(w0 + 40);
    await drag('s', 0, -30); // bottom upwards: smaller, ×2 (aspect 2:1)
    const w2 = await imgWidth(page);
    expect(w2).toBeLessThan(w1 - 40);
    await drag('ne', 50, 0);
    expect(await imgWidth(page)).toBeGreaterThan(w2 + 30);
    const box = await page.locator('#ed img').boundingBox();
    expect(box.width / box.height).toBeCloseTo(2, 1); // proportions kept
    expect(await page.evaluate(() => window.editor.getHTML())).not.toContain('height');
  });

  test('hovering an image shows a delete button; one click deletes it; undo brings it back', async ({ page }) => {
    await setupImg(page);
    await make(page, '<p>a</p>');
    await caret(page, '#ed p', 1);
    await page.evaluate(async () => window.editor.insertImageFile(await window.makeImage(120, 80)));
    await page.locator('#ed').click({ position: { x: 400, y: 5 } }); // deselect (beside the image)
    await page.mouse.move(0, 0);
    const del = page.getByRole('button', { name: 'Delete image' });
    await expect(del).toBeHidden();
    await page.locator('#ed img').hover();
    await expect(del).toBeVisible();
    await expect(page.locator('.ae-img-frame .ae-img-handle:visible')).toHaveCount(0); // handles only when selected
    await del.click();
    expect(await page.evaluate(() => document.querySelectorAll('#ed img').length)).toBe(0);
    await page.evaluate(() => window.editor.undo());
    expect(await page.evaluate(() => document.querySelectorAll('#ed img').length)).toBe(1);
  });

  test('the frame is clipped to the visible text area when the image is scrolled partly out', async ({ page }) => {
    await setupImg(page);
    await make(page, '<p>x</p>');
    await page.evaluate(() => { const e = document.getElementById('ed'); e.style.height = '150px'; e.style.overflow = 'auto'; });
    await caret(page, '#ed p', 1);
    await page.evaluate(async () => window.editor.insertImageFile(await window.makeImage(300, 600)));
    await page.evaluate(async () => { await document.querySelector('#ed img').decode(); document.getElementById('ed').scrollTop = 120; });
    await page.waitForTimeout(100);
    const clip = await page.evaluate(() => getComputedStyle(document.querySelector('.ae-img-frame')).clipPath);
    const diag = await page.evaluate(() => { const e = document.getElementById('ed'); return { scrollTop: e.scrollTop, scrollHeight: e.scrollHeight, clientHeight: e.clientHeight, img: document.querySelector('#ed img').getBoundingClientRect().toJSON(), box: e.getBoundingClientRect().toJSON() }; });
    expect(clip, JSON.stringify(diag)).toMatch(/inset\(\d+px/);
    expect(clip).not.toBe('inset(0px)');
  });

  test('WYSIWYG: borders off draws no borders, header cells and captions keep the browser look', async ({ page }) => {
    await make(page, '<p>x</p>');
    await caret(page, '#ed p', 1);
    await page.evaluate(() => window.editor.insertTable({ rows: 2, cols: 2, borders: false }));
    await page.evaluate(() => window.editor.toggleTableCaption());
    const styles = await page.evaluate(() => {
      const cs = (sel) => getComputedStyle(document.querySelector(sel));
      return { td: cs('#ed td').borderTopStyle, thAlign: cs('#ed th').textAlign, thBg: cs('#ed th').backgroundColor, caption: cs('#ed caption').textAlign, valign: cs('#ed td').verticalAlign };
    });
    // The same as the saved HTML shown anywhere else (only the faint editor guide outline differs).
    expect({ ...styles, caption: styles.caption.replace('-webkit-', '') }).toEqual({ td: 'none', thAlign: 'center', thBg: 'rgba(0, 0, 0, 0)', caption: 'center', valign: 'middle' });
  });

  test('getTableRects / focusTable: one entry per table; focusTable puts the caret in it', async ({ page }) => {
    await make(page, '<table><tbody><tr><td>a</td></tr></tbody></table><p>x</p><table><tbody><tr><td>b</td></tr></tbody></table>');
    expect(await page.evaluate(() => window.editor.getTableRects().length)).toBe(2);
    await page.evaluate(() => window.editor.focusTable(1));
    expect(await page.evaluate(() => getSelection().anchorNode.textContent)).toBe('b');
    expect(await page.evaluate(() => window.editor.checkSelectionState().table.rows)).toBe(1);
    await page.evaluate(() => window.editor.setEditable(false));
    expect(await page.evaluate(() => window.editor.getTableRects())).toEqual([]);
  });
});

test.describe('1.5.3 paste into an empty heading', () => {
  const paste = (page, h) => page.evaluate((h) => {
    const dt = new DataTransfer();
    dt.setData('text/html', h);
    dt.setData('text/plain', 'x');
    document.getElementById('ed').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, h);
  const caretInEmpty = (page, sel) => page.evaluate((sel) => {
    const el = document.querySelector(sel);
    document.getElementById('ed').focus();
    const r = document.createRange(); r.setStart(el, 0); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }, sel);

  test('paragraphs pasted into an empty heading line stay paragraphs, not <h2><p>…</p></h2>', async ({ page }) => {
    await skipWithoutSyntheticPaste(page);
    await make(page, '<h2>Title</h2><p>Body</p>');
    await page.locator('#ed').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Delete');
    const before = await html(page);
    await paste(page, '<p>One</p><p>Two</p>');
    expect(await html(page)).toBe('<p>One</p><p>Two</p>');
    // The caret is after the pasted text, and the paste is one undo step.
    await page.keyboard.type('!');
    expect(await html(page)).toBe('<p>One</p><p>Two!</p>');
    await page.evaluate(() => { window.editor.undo(); window.editor.undo(); });
    expect(await html(page)).toBe(before);
  });

  test('a list or paragraphs pasted on an empty heading between paragraphs', async ({ page }) => {
    await skipWithoutSyntheticPaste(page);
    await make(page, '<p>Intro</p><h3><br></h3><p>Body</p>');
    await caretInEmpty(page, '#ed h3');
    await paste(page, '<ul><li>a</li><li>b</li></ul>');
    expect(await html(page)).toBe('<p>Intro</p><ul><li>a</li><li>b</li></ul><p>Body</p>');
    await make(page, '<p>Intro</p><h3><br></h3><p>Body</p>');
    await caretInEmpty(page, '#ed h3');
    await paste(page, '<p>One</p><p>Two</p>');
    expect(await html(page)).toBe('<p>Intro</p><p>One</p><p>Two</p><p>Body</p>');
  });

  test('pasting at the end of a heading with text is unchanged: the first paragraph joins the heading', async ({ page }) => {
    await skipWithoutSyntheticPaste(page);
    await make(page, '<h2>Title</h2><p>Body</p>');
    await page.evaluate(() => window.caretIn('#ed h2', 5));
    await paste(page, '<p>One</p><p>Two</p>');
    expect(await html(page)).toBe('<h2>TitleOne</h2><p>Two</p><p>Body</p>');
  });
});
