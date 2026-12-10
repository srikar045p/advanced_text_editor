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

// 4. Sanity checks: every app must load its files from its own mount point.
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
