#!/usr/bin/env node
// Writes each page's HTML at build time, so search engines and AI crawlers that don't run
// JavaScript read the real content (headings, text, code), not an empty <div id="root">.
// React then hydrates the same markup in the browser.
//
// Run from an app folder after `vite build` and `vite build --ssr src/entry-server.tsx --outDir dist-ssr`:
//   node ../scripts/prerender.mjs <html file in dist> <export name> [<html file> <export name> ...]
// The server entry exports one function per page that returns the page's HTML string.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const app = process.cwd();
const pairs = process.argv.slice(2);
if (!pairs.length || pairs.length % 2) {
  console.error('Usage: prerender.mjs <html file> <export> [...]');
  process.exit(2);
}
const server = await import(pathToFileURL(path.join(app, 'dist-ssr', 'entry-server.js')).href);
const OUTLET = '<div id="root"></div>';
for (let i = 0; i < pairs.length; i += 2) {
  const file = path.join(app, 'dist', pairs[i]);
  const render = server[pairs[i + 1]];
  if (typeof render !== 'function') throw new Error(`entry-server has no export "${pairs[i + 1]}"`);
  const html = fs.readFileSync(file, 'utf8');
  if (!html.includes(OUTLET)) throw new Error(`${pairs[i]}: no empty ${OUTLET} to fill`);
  const body = render();
  if (!/<h1[\s>]/.test(body)) throw new Error(`${pairs[i]}: the rendered page has no <h1>`);
  fs.writeFileSync(file, html.replace(OUTLET, `<div id="root">${body}</div>`));
  console.log(`prerendered ${pairs[i]} (${(body.length / 1024).toFixed(1)} kB of HTML)`);
}
fs.rmSync(path.join(app, 'dist-ssr'), { recursive: true, force: true });
