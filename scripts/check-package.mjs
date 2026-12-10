#!/usr/bin/env node
// Checks what `npm publish` would upload from dist/advanced_text_editor, after `npm run package`.
// Fails when the tarball contains files that are not part of the library (demo site, tests,
// sources, secrets) or when it grows past the size budget.
//
// Usage: node scripts/check-package.mjs
// Exit code 0 = the package contents are as expected.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Packed (gzipped tarball) size limit in bytes. 1.5.2 packs to about 618 kB.
// Lower this as the package gets smaller, so it can't quietly grow back.
const MAX_PACKED_BYTES = 700 * 1024;

// Paths that must never be published.
const FORBIDDEN = [
  { re: /(^|\/)demos?\//, why: 'demo site code' },
  { re: /(^|\/)(test|tests|e2e|test-results|playwright-report)\//, why: 'tests' },
  { re: /(^|\/)node_modules\//, why: 'node_modules' },
  { re: /(^|\/)\.vercel\//, why: 'Vercel project settings' },
  { re: /(^|\/)\.env(\.|$)/, why: 'environment file' },
  { re: /(^|\/)\.npmrc$/, why: '.npmrc (may hold a token)' },
  { re: /\.(pem|key|tgz)$/, why: 'key or tarball' },
];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = path.join(root, 'dist', 'advanced_text_editor');
if (!fs.existsSync(path.join(pkgDir, 'package.json'))) {
  console.error('dist/advanced_text_editor not found. Run "npm run package" first.');
  process.exit(1);
}

const [result] = JSON.parse(
  execSync('npm pack --dry-run --json', { cwd: pkgDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
);
const problems = [];
for (const { path: file } of result.files) {
  const hit = FORBIDDEN.find(({ re }) => re.test(file));
  if (hit) problems.push(`${file}  (${hit.why})`);
}
if (result.size > MAX_PACKED_BYTES) {
  problems.push(`packed size ${(result.size / 1024).toFixed(1)} kB is over the ${MAX_PACKED_BYTES / 1024} kB budget`);
}

const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
console.log(`${result.name}@${result.version}: ${result.entryCount} files, ${kb(result.size)} packed, ${kb(result.unpackedSize)} unpacked`);
if (problems.length) {
  console.error('Package check failed:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log('Package check passed.');
