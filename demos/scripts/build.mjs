#!/usr/bin/env node
// Builds the demo site into demos/out:
//   /          landing page (landing/, Vite + React)
//   /angular/  Angular demo (angular/, Angular CLI)
//   /react/    React demo   (react/, Vite + React)
//
// Each app is a standalone project with its own package.json and lockfile, and installs the
// published package from npm (pinned version). Nothing here touches the library build.
//
// Usage (from demos/):
//   node scripts/build.mjs                  install, build and assemble everything
//   node scripts/build.mjs --skip-install   reuse existing node_modules (faster locally)
//   node scripts/build.mjs --sync-css-only  copy shared/site.css into each app and stop
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const demos = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(demos, 'out');
const args = new Set(process.argv.slice(2));

const APPS = [
  { dir: 'landing', dist: 'dist', mount: '' },
  // Angular's application builder writes the browser files to dist/<project>/browser.
  { dir: 'angular', dist: 'dist/angular/browser', mount: 'angular' },
  { dir: 'react', dist: 'dist', mount: 'react' },
];
const CSS_TARGET = { landing: 'src/site.css', angular: 'src/site.css', react: 'src/site.css' };

function run(cmd, cwd) {
  console.log(`\n> ${cmd}   (${path.relative(demos, cwd) || '.'})`);
  execSync(cmd, { cwd, stdio: 'inherit', env: { ...process.env, NG_CLI_ANALYTICS: 'false' } });
}

// 1. Shared site styles: each app keeps a copy so it also builds on its own (StackBlitz, forks).
const sharedCss = fs.readFileSync(path.join(demos, 'shared', 'site.css'));
for (const app of APPS) fs.writeFileSync(path.join(demos, app.dir, CSS_TARGET[app.dir]), sharedCss);
if (args.has('--sync-css-only')) {
  console.log('Copied shared/site.css into each app.');
  process.exit(0);
}

// 2. Install and build each app.
for (const app of APPS) {
  const cwd = path.join(demos, app.dir);
  if (!args.has('--skip-install')) run('npm ci --no-audit --no-fund', cwd);
  run('npm run build', cwd);
}

// 3. Assemble one static site.
fs.rmSync(out, { recursive: true, force: true });
for (const app of APPS) {
  const from = path.join(demos, app.dir, app.dist);
  if (!fs.existsSync(path.join(from, 'index.html'))) {
    throw new Error(`${app.dir}: no index.html in ${path.relative(demos, from)}. Did its output path change?`);
  }
  fs.cpSync(from, path.join(out, app.mount), { recursive: true });
}

// 4. Sitemap for search engines (robots.txt and llms.txt are static files in landing/public).
const SITE = 'https://advancedtexteditor-demos.vercel.app';
const today = new Date().toISOString().slice(0, 10);
const urls = ['/', '/docs/', '/angular/', '/react/']
  .map((p) => `  <url><loc>${SITE}${p}</loc><lastmod>${today}</lastmod></url>`).join('\n');
fs.writeFileSync(path.join(out, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);

// 5. Sanity checks: every app must load its files from its own mount point, and every page must
// carry its content in the HTML (prerendered, or the Angular page's static copy) for crawlers.
for (const file of ['index.html', 'docs/index.html', 'angular/index.html', 'react/index.html']) {
  const html = fs.readFileSync(path.join(out, file), 'utf8');
  if (!/<h1[\s>]/.test(html)) throw new Error(`${file} has no <h1> in its HTML: crawlers would see an empty page.`);
  if (!/<link rel="canonical"/.test(html)) throw new Error(`${file} has no canonical link.`);
  // Search results cut longer ones off, and Bing Webmaster Tools flags them.
  const title = (html.match(/<title>([^<]*)<\/title>/) ?? [])[1] ?? '';
  const description = (html.match(/<meta name="description" content="([^"]*)"/) ?? [])[1] ?? '';
  if (title.length < 20 || title.length > 60) throw new Error(`${file}: title is ${title.length} characters (keep it 20-60).`);
  if (description.length < 70 || description.length > 160) throw new Error(`${file}: description is ${description.length} characters (keep it 70-160).`);
}
// Google Search Console and Bing Webmaster Tools re-check these tags; losing one unverifies the site.
const home = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
for (const name of ['google-site-verification', 'msvalidate.01']) {
  if (!home.includes(`<meta name="${name}"`)) throw new Error(`index.html lost its ${name} meta tag.`);
}
for (const file of ['robots.txt', 'llms.txt', 'sitemap.xml', 'media/og-image-v1.png']) {
  if (!fs.existsSync(path.join(out, file))) throw new Error(`${file} is missing from the site.`);
}
const expectations = [
  ['index.html', /src="\/assets\//],
  ['docs/index.html', /src="\/assets\//],
  ['docs/overview.webp', /./],
  ['angular/index.html', /<base href="\/angular\/">/],
  ['react/index.html', /src="\/react\/assets\//],
];
for (const [file, pattern] of expectations) {
  const html = fs.readFileSync(path.join(out, file), 'utf8');
  if (!pattern.test(html)) throw new Error(`${file} does not match ${pattern}: check the app's base path.`);
}
console.log(`\nDemo site ready in ${path.relative(process.cwd(), out) || out}`);
