#!/usr/bin/env node
// Regenerates the editor screenshots used on the docs page (landing/public/docs/*.webp).
// Run it after upgrading the pinned editor version, so the pictures match what users install.
//
// Needs Playwright and Google Chrome. Playwright is taken from the repository root, so run
// `npm ci` at the root first (and `npx playwright install chrome` if Chrome is missing).
//
//   cd demos && node scripts/capture-screenshots.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const demos = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const landing = path.join(demos, 'landing');
const outDir = path.join(landing, 'public', 'docs');
const PORT = 4510;
const BASE = `http://localhost:${PORT}/capture.html?shot=`;

const { chromium } = createRequire(path.join(demos, '..', 'package.json'))('playwright');

// The harness page: Vite's dev server serves capture.html even though the build ignores it.
const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: landing, stdio: 'ignore', detached: true });
// Kill the whole process group (npx and the vite process it starts).
const stop = () => {
  try {
    process.kill(-vite.pid);
  } catch {
    // already gone
  }
};
process.on('exit', stop);

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`http://localhost:${PORT}/capture.html`)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Vite dev server did not start');
}

const EDIT = '[contenteditable="true"]';

// Each shot: open the harness in a state, then put the editor where the picture should show it.
const SHOTS = {
  overview: async (page) => {
    await page.getByText('billing page').click();
  },
  colours: async (page) => {
    await page.getByText('Teams on the Pro plan').click();
    await page.getByRole('button', { name: 'Text colour', exact: true }).click();
  },
  table: async (page) => {
    await page.getByText('$12 / month').click();
  },
  image: async (page) => {
    await page.locator(`${EDIT} img`).click();
  },
  paste: async (page) => {
    // A paste of formatted HTML, as copied from a web page, then the paste options appear.
    await page.locator(EDIT).evaluate((el) => {
      const last = el.lastElementChild ?? el;
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(last);
      range.collapse(false);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      // Copied from a web page: the page's font, size and colour on everything, plus a red word
      // and a highlight. Clean (the default) drops the page's look and keeps the meaning.
      const html =
        '<div style="font-family: Georgia, serif; font-size: 19px; color: #3f3f46; background: #fffbeb;">' +
        '<h3 style="font-family: Georgia, serif; color: #3f3f46;">Action items</h3>' +
        '<ul><li><b>Ship</b> the new exports by <span style="color: #dc2626;">Friday</span></li>' +
        '<li>Review the <span style="background-color: #fde047;">pricing page</span></li></ul></div>' +
        '<script>alert(1)<\/script><img src="x" onerror="alert(1)">';
      const data = new DataTransfer();
      data.setData('text/html', html);
      data.setData('text/plain', 'Action items\nShip the new exports by Friday\nReview the pricing page');
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    });
  },
  limit: async (page) => {
    await page.locator(EDIT).click();
    await page.keyboard.press('Control+End');
    // Typing past maxWords: the edit that goes over is undone, the counter shows n / max.
    await page.keyboard.type(' Highly recommended overall.', { delay: 15 });
  },
  preview: async () => {},
  dark: async (page) => {
    await page.getByText('billing page').click();
  },
};

/** Clip around the editor plus any floating panel or popup it opened. */
async function clipFor(page) {
  return page.evaluate(() => {
    const editor = document.querySelector('#shot .editor-wrapper') ?? document.getElementById('shot');
    const rects = [editor.getBoundingClientRect()];
    for (const el of document.querySelectorAll('body *')) {
      const style = getComputedStyle(el);
      if (style.position !== 'fixed' || style.display === 'none' || style.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) rects.push(r);
    }
    const pad = 12;
    const x = Math.max(0, Math.min(...rects.map((r) => r.left)) - pad);
    const y = Math.max(0, Math.min(...rects.map((r) => r.top)) - pad);
    const right = Math.max(...rects.map((r) => r.right)) + pad;
    const bottom = Math.max(...rects.map((r) => r.bottom)) + pad;
    return { x, y, width: Math.ceil(right - x), height: Math.ceil(bottom - y) };
  });
}

await waitForServer();
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1000, height: 1100 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.on('dialog', (d) => d.dismiss()); // the paste shot includes a script: it must never run
const summary = [];
const sizes = {};
try {
  for (const [name, act] of Object.entries(SHOTS)) {
    await page.goto(BASE + name);
    await page.waitForSelector('.editor-wrapper');
    await page.waitForTimeout(400);
    await act(page);
    await page.mouse.move(0, 0); // no hover tooltips in the picture
    await page.waitForTimeout(500);
    const clip = await clipFor(page);
    const png = await page.screenshot({ clip });
    // Encode as WebP in the browser (Chrome can), so no image tooling is needed here.
    const webp = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      canvas.getContext('2d').drawImage(img, 0, 0);
      return canvas.toDataURL('image/webp', 0.86).split(',')[1];
    }, png.toString('base64'));
    const file = path.join(outDir, `${name}.webp`);
    fs.writeFileSync(file, Buffer.from(webp, 'base64'));
    sizes[name] = { width: clip.width, height: clip.height };
    summary.push(`${name}.webp  ${clip.width}x${clip.height}  ${(fs.statSync(file).size / 1024).toFixed(0)} kB`);
  }
} finally {
  await browser.close();
  stop();
}
// Image sizes for the docs page's width/height attributes (no layout shift while loading).
fs.writeFileSync(path.join(landing, 'src', 'docs-shots.json'), JSON.stringify(sizes, null, 2) + '\n');
console.log(summary.join('\n'));
