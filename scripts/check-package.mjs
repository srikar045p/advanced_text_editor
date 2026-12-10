#!/usr/bin/env node
// Checks what `npm publish` would upload from dist/advanced_text_editor, after `npm run package`.
// Fails when the tarball contains files that are not part of the library (demo site, tests,
// sources, source maps, secrets), when the core is shipped more than once (or the entries
// hand out different copies of its classes), or when it grows past the size budget.
//
// Usage: node scripts/check-package.mjs
// Exit code 0 = the package contents are as expected.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build as esbuild } from 'esbuild';

// Packed (gzipped tarball) size limit in bytes. 1.5.2 packed to 618 kB; 1.5.3, with one shared
// core and no source maps, to about 235 kB. Keep it close, so the size can't quietly grow back.
const MAX_PACKED_BYTES = 270 * 1024;

// Paths that must never be published.
const FORBIDDEN = [
  { re: /(^|\/)demos?\//, why: 'demo site code' },
  { re: /(^|\/)(test|tests|e2e|test-results|playwright-report)\//, why: 'tests' },
  { re: /(^|\/)node_modules\//, why: 'node_modules' },
  { re: /(^|\/)\.vercel\//, why: 'Vercel project settings' },
  { re: /(^|\/)\.env(\.|$)/, why: 'environment file' },
  { re: /(^|\/)\.npmrc$/, why: '.npmrc (may hold a token)' },
  { re: /\.(pem|key|tgz)$/, why: 'key or tarball' },
  { re: /\.map$/, why: 'source map (sources are not published)' },
  { re: /^angular\/core\//, why: 'second copy of the core in the Angular entry' },
  { re: /^CHANGELOG\.md$/, why: 'changelog (linked from the README instead)' },
];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// PKG_DIR checks another unpacked package instead (e.g. an older release, to see the check catch it).
const pkgDir = process.env.PKG_DIR ? path.resolve(process.env.PKG_DIR) : path.join(root, 'dist', 'advanced_text_editor');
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

// One copy of the core: only one ESM and one CommonJS file may define EditorCore, and the
// entries must hand out the same classes (instanceof ImageError works across entry points).
for (const ext of ['js', 'cjs']) {
  const defining = result.files
    .map((f) => f.path)
    .filter((f) => f.endsWith(`.${ext}`) && /class EditorCore\b/.test(fs.readFileSync(path.join(pkgDir, f), 'utf8')));
  if (defining.length !== 1) problems.push(`EditorCore is defined in ${defining.length} .${ext} files (want 1): ${defining.join(', ')}`);
}
const angularJs = result.files.map((f) => f.path).filter((f) => f.startsWith('angular/') && f.endsWith('.js'));
for (const f of angularJs) {
  if (/['"]\.\.\/core\//.test(fs.readFileSync(path.join(pkgDir, f), 'utf8'))) problems.push(`${f} imports its own core copy (../core/)`);
}
if (!fs.existsSync(path.join(pkgDir, 'internal.js'))) {
  problems.push('internal.js (the core entry the components share) is missing');
} else {
  const esmCore = await import(pathToFileURL(path.join(pkgDir, 'core.js')).href);
  const esmInternal = await import(pathToFileURL(path.join(pkgDir, 'internal.js')).href);
  if (esmCore.ImageError !== esmInternal.ImageError) problems.push('ESM: ImageError from the root is not the one the components use');
  const require = createRequire(import.meta.url);
  if (require(path.join(pkgDir, 'core.cjs')).ImageError !== require(path.join(pkgDir, 'internal.cjs')).ImageError) {
    problems.push('CommonJS: ImageError from the root is not the one the components use');
  }
}

// What an app pays: importing the React component and something from the root must not add a
// second core to the bundle.
const bundleSize = async (code) => {
  const out = await esbuild({
    stdin: { contents: code, resolveDir: pkgDir, loader: 'js' },
    bundle: true, minify: true, write: false, format: 'esm', logLevel: 'silent',
    external: ['react', 'react-dom', 'react/jsx-runtime', 'dompurify'],
  });
  return out.outputFiles[0].contents.length;
};
const reactOnly = await bundleSize("export { AdvancedEditor } from './react.js';");
const reactAndRoot = await bundleSize("export { AdvancedEditor } from './react.js'; export { ImageError, DEFAULT_COLORS, EditorCore } from './core.js';");
if (reactAndRoot - reactOnly > 4 * 1024) {
  problems.push(`React + root imports bundle to ${reactAndRoot} B vs ${reactOnly} B for React alone: a second copy of the core?`);
}

const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
console.log(`App bundle (minified, deps external): React entry ${kb(reactOnly)}, React + root imports ${kb(reactAndRoot)}`);
console.log(`${result.name}@${result.version}: ${result.entryCount} files, ${kb(result.size)} packed, ${kb(result.unpackedSize)} unpacked`);
if (problems.length) {
  console.error('Package check failed:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log('Package check passed.');
