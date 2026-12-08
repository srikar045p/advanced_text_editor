// Bundles small fixture apps against the built package so tests exercise exactly what ships.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
// PKG_DIR lets you run the suite against another build (e.g. an older release) to confirm a test catches a regression.
const pkgDir = process.env.PKG_DIR ? path.resolve(process.env.PKG_DIR) : path.join(root, 'dist', 'advanced_text_editor');
const outDir = path.join(here, '.build');

// Resolve '@srikarp/advanced_text_editor[/sub]' through the published package.json "exports".
const usePublishedPackage = {
  name: 'published-package',
  setup(b) {
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
    b.onResolve({ filter: /^@srikarp\/advanced_text_editor(\/.*)?$/ }, (args) => {
      const sub = args.path.replace('@srikarp/advanced_text_editor', '.') || '.';
      const target = pkg.exports[sub];
      if (!target) return { errors: [{ text: `"${sub}" is not exported by the package` }] };
      // The ESM path, as a bundler resolves it (entries may nest import / require conditions).
      const file = typeof target === 'string' ? target : (target.import?.default ?? target.default);
      return { path: path.join(pkgDir, file) };
    });
  },
};

export default async function globalSetup() {
  if (!fs.existsSync(path.join(pkgDir, 'package.json'))) {
    throw new Error('dist/advanced_text_editor not found. Run "npm run package" first (npm test does this).');
  }
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const common = {
    bundle: true,
    format: 'iife',
    target: 'es2022',
    plugins: [usePublishedPackage],
    nodePaths: [path.join(root, 'node_modules')],
    logLevel: 'warning',
    define: { 'process.env.NODE_ENV': '"development"' },
  };

  for (const name of ['core', 'react', 'angular']) {
    const entry = fs.readdirSync(path.join(here, 'fixtures')).find((f) => f.startsWith(`${name}.entry.`));
    try {
      await build({
      ...common,
      entryPoints: [path.join(here, 'fixtures', entry)],
      outfile: path.join(outDir, `${name}.js`),
      tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } },
      jsx: 'automatic',
      });
    } catch (err) {
      // Keep other fixtures usable; tests for this one will fail with the build error.
      fs.writeFileSync(path.join(outDir, `${name}.js`),
        `window.bootError = ${JSON.stringify('Fixture build failed: ' + err.message)}; window.ready = true;`);
    }
    fs.writeFileSync(
      path.join(outDir, `${name}.html`),
      `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${path.join(pkgDir, 'editor.css')}"></head>
<body><div id="root"></div><app-root></app-root><script src="./${name}.js"></script></body></html>`,
    );
  }
}
