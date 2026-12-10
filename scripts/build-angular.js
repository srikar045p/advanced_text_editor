const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist', 'angular');

try {
  // When run via `npm run build:angular`, npm puts node_modules/.bin on the PATH, so `ngc`
  // works on Linux, macOS and Windows (ngc.cmd).
  const command = 'ngc -p tsconfig.angular.json';
  console.log(`Running Angular Compiler: ${command}`);
  fs.rmSync(outDir, { recursive: true, force: true });
  execSync(command, { cwd: rootDir, stdio: 'inherit', shell: true });
} catch (error) {
  console.error('Angular build failed.');
  process.exit(1);
}

// ngc compiles the core again into dist/angular/core. Point the Angular component's JS at the
// shared build instead, so the package holds one copy of the core:
//   '../core/<module>.js' -> '../../internal.js'   (dist/internal.js re-exports every module)
// Then drop dist/angular/core. (The Angular .d.ts files go to dist/angular/*.d.ts, because
// declarationDir is dist, and already import the shared types in dist/core.)
const angularDir = path.join(outDir, 'angular');
const CORE_IMPORT = /(['"])\.\.\/core\/([\w-]+)\.js\1/g;
let rewritten = 0;
for (const file of fs.readdirSync(angularDir)) {
  const full = path.join(angularDir, file);
  if (!file.endsWith('.js')) continue;
  const src = fs.readFileSync(full, 'utf8');
  const out = src.replace(CORE_IMPORT, (_m, q) => `${q}../../internal.js${q}`);
  if (out !== src) {
    fs.writeFileSync(full, out);
    rewritten++;
  }
}
const leftover = fs.readdirSync(angularDir).filter((f) => f.endsWith('.js'))
  .filter((f) => /['"]\.\.\/core\//.test(fs.readFileSync(path.join(angularDir, f), 'utf8')));
if (leftover.length) {
  console.error('Angular build: imports of ../core/ left in', leftover.join(', '));
  process.exit(1);
}
fs.rmSync(path.join(outDir, 'core'), { recursive: true, force: true });
console.log(`Angular build completed (${rewritten} files now use the shared core).`);
