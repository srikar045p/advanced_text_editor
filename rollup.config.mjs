import typescript from '@rollup/plugin-typescript';
import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import peerDepsExternal from 'rollup-plugin-peer-deps-external';
import postcss from 'rollup-plugin-postcss';
import { dts } from 'rollup-plugin-dts';

// Runtime dependencies and peers are never bundled: consumers install them,
// so they get security patches (e.g. DOMPurify) without a new release of this package.
const external = ['react', 'react-dom', 'react/jsx-runtime', 'dompurify'];

const tsPlugins = () => [
  peerDepsExternal(),
  resolve(),
  commonjs(),
  typescript({
    tsconfig: './tsconfig.json',
    declaration: false,
    declarationDir: undefined,
    sourceMap: false,
  }),
];

const targets = process.env.TARGET ? [process.env.TARGET] : ['js', 'styles'];

const config = [];

// One build for every JS entry, so the core exists once in the package:
//   core.js      the public API (also the package root)
//   react.js     the React component
//   internal.js  everything the components need from the core; the Angular build imports it
//                (scripts/build-angular.js). Not in "exports".
// Code they share goes to chunks/, which every entry imports, so an app that uses the React
// component and imports from the root loads the core once, and its classes are the same objects.
// No source maps: the package ships readable, unminified JS.
if (targets.includes('js')) {
  const input = { core: 'src/core/index.ts', internal: 'src/core/internal.ts', react: 'src/react/index.ts' };
  // "use client" lets React Server Components frameworks (Next.js App Router) import the
  // component directly; other bundlers ignore it. Only the React entry gets it.
  const banner = (chunk) => (chunk.isEntry && chunk.name === 'react' ? "'use client';" : '');
  config.push({
    input,
    output: [
      { dir: 'dist', format: 'esm', entryFileNames: '[name].js', chunkFileNames: 'chunks/[name]-[hash].js', banner },
      // CommonJS for require() users (e.g. Jest without ESM transforms).
      { dir: 'dist', format: 'cjs', entryFileNames: '[name].cjs', chunkFileNames: 'chunks/[name]-[hash].cjs', exports: 'named', banner },
    ],
    plugins: tsPlugins(),
    external,
  });
}

// Stylesheet is built on its own so no JS entry (or its .d.ts) references .scss files.
if (targets.includes('styles')) {
  config.push({
    input: 'src/styles/index.ts',
    output: { file: 'dist/.styles-entry.js', format: 'esm' },
    plugins: [
      postcss({ extract: 'editor.css', minimize: true }),
      typescript({ tsconfig: './tsconfig.json', declaration: false, declarationDir: undefined }),
    ],
  });
}

// Types for the CommonJS entries: one bundled .d.cts each (the per-file .d.ts are ESM types,
// because the package is "type": "module"). Built from the declarations of build:types.
if (targets.includes('cjs-types')) {
  for (const name of ['core', 'react']) {
    config.push({
      input: `dist/${name}/index.d.ts`,
      output: { file: `dist/${name}.d.cts`, format: 'es' },
      plugins: [dts()],
      external: [...external, /\.s?css$/],
    });
  }
}

export default config;
