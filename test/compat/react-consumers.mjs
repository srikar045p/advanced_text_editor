#!/usr/bin/env node
// Installs a packed tarball of this library into real consumer setups and checks they build:
//   1. Next.js (latest) App Router: server page renders <AdvancedEditor>, layout imports /styles
//   2. TypeScript type-check of every entry point under each moduleResolution mode,
//      with skipLibCheck off (so our .d.ts files are checked too).
//   3. Jest 29 with CommonJS + jsdom and no transform settings (require() entries, no execCommand).
//   4. "Are the types wrong" for import and require of every JS entry.
//
// Usage: node test/compat/react-consumers.mjs [path/to/package.tgz]   (default: pack dist/)
// Exit code 0 = all scenarios pass.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sh = (cmd, cwd, env = {}) =>
  execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', env: { ...process.env, ...env } });
const tail = (e) => `${e.stdout || ''}${e.stderr || ''}`.trim().split('\n').filter(Boolean).slice(-8).join('\n');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'react-consumers-'));
let tarball = process.argv[2] && path.resolve(process.argv[2]);
if (!tarball) {
  const name = sh(`npm pack --pack-destination "${work}"`, path.join(root, 'dist', 'advanced_text_editor')).trim().split('\n').pop();
  tarball = path.join(work, name);
}

const results = [];
const check = (name, fn) => {
  try { fn(); results.push([name, true]); console.log(`PASS  ${name}`); }
  catch (e) { results.push([name, false]); console.log(`FAIL  ${name}\n${tail(e).replace(/^/gm, '      ')}`); }
};

// ── 1. Next.js App Router ─────────────────────────────────────────────
const next = path.join(work, 'next');
fs.mkdirSync(path.join(next, 'app'), { recursive: true });
fs.writeFileSync(path.join(next, 'package.json'), JSON.stringify({ name: 'next-consumer', private: true }));
fs.writeFileSync(path.join(next, 'app', 'layout.tsx'), `import '@srikarp/advanced_text_editor/styles';
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html><body>{children}</body></html>;
}
`);
// The usual setup: a client component holding the editor's state, used from a server page.
fs.writeFileSync(path.join(next, 'app', 'notes-editor.tsx'), `'use client';
import { useState } from 'react';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';
export function NotesEditor() {
  const [html, setHtml] = useState('<p>Hi</p>');
  return <AdvancedEditor initialValue={html} onChange={setHtml} />;
}
`);
fs.writeFileSync(path.join(next, 'app', 'page.tsx'), `import { NotesEditor } from './notes-editor';
export default function Page() {
  return <NotesEditor />;
}
`);
sh(`npm i --no-audit --no-fund next@latest react@latest react-dom@latest typescript@latest @types/react@latest @types/node "${tarball}"`, next);
check('Next.js App Router build (client editor component + /styles import)', () => sh('npx next build', next, { NEXT_TELEMETRY_DISABLED: '1' }));

// ── 2. TypeScript moduleResolution matrix ─────────────────────────────
const ts = path.join(work, 'ts');
fs.mkdirSync(ts);
fs.writeFileSync(path.join(ts, 'package.json'), JSON.stringify({ name: 'ts-consumer', private: true, type: 'module' }));
fs.writeFileSync(path.join(ts, 'a.ts'), `import { EditorCore } from '@srikarp/advanced_text_editor';
import { EditorCore as Core2, type EditorState, type SelectionHandle } from '@srikarp/advanced_text_editor/core';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';
import '@srikarp/advanced_text_editor/styles';
export const all: unknown[] = [EditorCore, Core2, AdvancedEditor, EditorCore.normalizeUrl('example.com')];
export const sel = (e: EditorCore): boolean => e.restoreSelection(e.saveSelection() as SelectionHandle | null) && e.undo();
export type S = EditorState;
// 1.3.0 API
import { DEFAULT_FONT_SIZES, DEFAULT_LINE_HEIGHTS, parseFontSize } from '@srikarp/advanced_text_editor/core';
import { createElement } from 'react';
export const v130 = (e: EditorCore): boolean =>
  e.setFontSize(16) && e.setFontSize('15px') && e.setLineHeight(1.5) && e.setLineHeight(null) && e.setListStyle('a')
  && parseFontSize('12') === 12 && DEFAULT_FONT_SIZES.length > 0 && DEFAULT_LINE_HEIGHTS.length > 0;
export const st = (s: EditorState): (string | null)[] => [s.fontSize, s.lineHeight, s.bulletStyle];
export const el = createElement(AdvancedEditor, {
  initialValue: '', onChange: () => {}, fontSizes: [10, 20], lineHeights: [1, 2],
  minHeight: 120, maxHeight: '50vh', resizable: true, tooltips: false,
  colors: [{ value: '#123456', name: 'Brand' }], highlightColors: [], colorColumns: 5, recentColors: 0,
  previewOnClose: true, showReopenButton: false, open: false, onOpen: () => {}, onClose: () => {},
});
// 1.4.0 API
import { DEFAULT_COLORS, HR_STYLES, type HrOptions, type ColorKind } from '@srikarp/advanced_text_editor/core';
export const v140 = (e: EditorCore, kind: ColorKind, o: HrOptions): boolean =>
  e.setColor(kind, '#ff0000') && e.setColor(kind, null) && e.removeColor('highlight') && e.insertHorizontalRule(o)
  && e.styleHorizontalRule({ style: HR_STYLES[0], width: 50 }) && e.deleteHorizontalRule() && DEFAULT_COLORS.length > 0;
export const st140 = (s: EditorState) => [s.textColor, s.highlightColor, s.horizontalRule?.selected];
`);
// typescript@5 too: TypeScript 6+ removed moduleResolution=node10, which older projects still use.
sh(`npm i --no-audit --no-fund typescript@latest ts5@npm:typescript@5.9 react@latest @types/react@latest "${tarball}"`, ts);
for (const [label, tsc, resolution, mod, extra] of [
  ['TS 5.9, node10, no esModuleInterop', 'node_modules/ts5/bin/tsc', 'node10', 'commonjs', '--esModuleInterop false'],
  ['TS latest, node16', 'npx tsc', 'node16', 'node16', ''],
  ['TS latest, nodenext', 'npx tsc', 'nodenext', 'nodenext', ''],
  ['TS latest, bundler (side-effect imports checked)', 'npx tsc', 'bundler', 'esnext', '--noUncheckedSideEffectImports true'],
]) {
  check(`TypeScript: ${label}`, () =>
    sh(`${tsc.startsWith('node_') ? 'node ' + tsc : tsc} --noEmit --strict --skipLibCheck false --jsx react-jsx ` +
       `--target es2022 --lib es2022,dom --module ${mod} --moduleResolution ${resolution} ${extra} a.ts`, ts));
}

// ── 3. Jest (CommonJS + jsdom), no transforms or transformIgnorePatterns ─────
const jest = path.join(work, 'jest');
fs.mkdirSync(jest, { recursive: true });
fs.writeFileSync(path.join(jest, 'package.json'), JSON.stringify({ name: 'jest-consumer', private: true, jest: { testEnvironment: 'jsdom' } }));
fs.writeFileSync(path.join(jest, 'editor.test.js'), `
const { EditorCore } = require('@srikarp/advanced_text_editor/core');
const { AdvancedEditor } = require('@srikarp/advanced_text_editor/react');
const React = require('react');
const { act } = require('react');
const { createRoot } = require('react-dom/client');
global.IS_REACT_ACT_ENVIRONMENT = true;
test('core loads with require() and sanitizes in jsdom', () => {
  const div = document.body.appendChild(document.createElement('div'));
  const ed = new EditorCore(div, { initialValue: '<p>Hi <script>x()</script><b>there</b></p>' });
  expect(ed.getHTML()).toBe('<p>Hi <b>there</b></p>');
  ed.destroy();
});
test('React component renders in jsdom', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(AdvancedEditor, { initialValue: '<p>Hello</p>', onChange: () => {} })); });
  expect(host.querySelector('.editor-content').innerHTML).toBe('<p>Hello</p>');
  await act(async () => root.unmount());
});
`);
check('Jest 29 (CommonJS + jsdom, no transform settings)', () => {
  sh(`npm i --no-audit --no-fund jest@29 jest-environment-jsdom@29 react@19 react-dom@19 "${tarball}"`, jest);
  sh('npx jest --ci', jest);
});

// ── 4. "Are the types wrong": every entry, every resolution mode (Angular / styles are ESM-only by design)
check('Types for import and require (arethetypeswrong)', () => {
  sh(`npx --yes @arethetypeswrong/cli "${tarball}" --exclude-entrypoints ./angular ./styles`, work);
});

fs.rmSync(work, { recursive: true, force: true });
const failed = results.filter(([, ok]) => !ok).length;
console.log(failed ? `\n${failed} scenario(s) failed` : '\nAll consumer scenarios passed');
process.exit(failed ? 1 : 0);
