#!/usr/bin/env node
// Compiles a tiny Angular consumer app (ngc, strictTemplates) against a packed tarball
// of this library, for a given Angular major version. Then runs that version's linker
// over the library's partial-compiled output.
//
// Usage: node test/compat/angular-consumer.mjs <angularMajor> [path/to/package.tgz]
// Exit code 0 = compatible.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TS_FOR_ANGULAR = { 14: '~4.8.4', 15: '~4.9.5', 16: '~5.1.6', 17: '~5.4.5', 18: '~5.5.4', 19: '~5.7.3', 20: '~5.8.3', 21: '~5.9.3', 22: '~6.0.2' };

const major = process.argv[2];
if (!TS_FOR_ANGULAR[major]) {
  console.error(`Usage: angular-consumer.mjs <${Object.keys(TS_FOR_ANGULAR).join('|')}> [tarball]`);
  process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });

let tarball = process.argv[3] && path.resolve(process.argv[3]);
const work = fs.mkdtempSync(path.join(os.tmpdir(), `ng${major}-consumer-`));
if (!tarball) {
  const pkgDir = path.join(root, 'dist', 'advanced_text_editor');
  const name = run(`npm pack --pack-destination "${work}"`, pkgDir).trim().split('\n').pop();
  tarball = path.join(work, name);
}

const v = `@${major}`;
fs.writeFileSync(path.join(work, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }));
run(`npm i --no-audit --no-fund ${process.env.LEGACY_PEERS ? "--legacy-peer-deps " : ""}@angular/core${v} @angular/common${v} @angular/forms${v} @angular/compiler${v} ` +
    `@angular/compiler-cli${v} @angular/platform-browser${v} rxjs@7 @babel/core@${Number(major) >= 22 ? 8 : 7} typescript@${TS_FOR_ANGULAR[major]} "${tarball}"`, work);

fs.mkdirSync(path.join(work, 'src'));
fs.writeFileSync(path.join(work, 'src', 'app.ts'), `
import { Component, NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule, FormControl } from '@angular/forms';
import { EditorComponent, EditorModule } from '@srikarp/advanced_text_editor/angular';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [EditorComponent, FormsModule, ReactiveFormsModule],
  template: \`
    <advanced-editor [(ngModel)]="html" placeholder="Write" [showWordCount]="false" (closed)="done()"></advanced-editor>
    <advanced-editor [formControl]="ctrl"></advanced-editor>
    <advanced-editor [formControl]="ctrl" [fontSizes]="[10, 20]" [lineHeights]="[1, 2]" [minHeight]="120" maxHeight="50vh" resizable [tooltips]="false" [colorColumns]="5" [recentColors]="0" previewOnClose [showReopenButton]="false" [open]="true" (opened)="done()"></advanced-editor>\`,
})
export class AppComponent { html = '<p>x</p>'; ctrl = new FormControl(''); done() {} }

@NgModule({ imports: [EditorModule] })
export class LegacyModule {}
`);
fs.writeFileSync(path.join(work, 'tsconfig.json'), JSON.stringify({
  compilerOptions: {
    strict: true, target: 'ES2020', module: 'ES2020', moduleResolution: Number(major) >= 22 ? 'bundler' : 'node', experimentalDecorators: true,
    skipLibCheck: true, rootDir: 'src', outDir: 'out', lib: ['ES2020', 'DOM'], useDefineForClassFields: false,
  },
  files: ['src/app.ts'],
  angularCompilerOptions: { strictTemplates: true },
}));
fs.writeFileSync(path.join(work, 'link.mjs'), `
import { transformAsync } from '@babel/core';
import linker from '@angular/compiler-cli/linker/babel';
import fs from 'node:fs';
const dir = 'node_modules/@srikarp/advanced_text_editor/angular/angular/';
for (const f of ['editor.component.js', 'editor.module.js']) {
  const out = await transformAsync(fs.readFileSync(dir + f, 'utf8'), { filename: dir + f, plugins: [linker], configFile: false, babelrc: false });
  if (out.code.includes('ɵɵngDeclare')) throw new Error('not linked: ' + f);
}
`);

let ok = true;
try {
  run('npx ngc -p tsconfig.json', work);
  console.log(`Angular ${major}: ngc strictTemplates ... OK`);
} catch (e) {
  ok = false;
  console.log(`Angular ${major}: ngc strictTemplates ... FAILED\n${(e.stdout || '') + (e.stderr || '')}`.trim());
}
try {
  run('node link.mjs', work);
  console.log(`Angular ${major}: linker ................ OK`);
} catch (e) {
  ok = false;
  console.log(`Angular ${major}: linker ................ FAILED\n${(e.stdout || '') + (e.stderr || '')}`.trim().split('\n').slice(0, 6).join('\n'));
}
fs.rmSync(work, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
