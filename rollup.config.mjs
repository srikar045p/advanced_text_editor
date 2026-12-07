import typescript from '@rollup/plugin-typescript';
import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import peerDepsExternal from 'rollup-plugin-peer-deps-external';
import postcss from 'rollup-plugin-postcss';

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
  }),
];

const targets = process.env.TARGET ? [process.env.TARGET] : ['core', 'react', 'styles'];

const config = [];

if (targets.includes('core')) {
  config.push({
    input: 'src/core/index.ts',
    output: { file: 'dist/core.js', format: 'esm', sourcemap: true },
    plugins: tsPlugins(),
    external,
  });
}

if (targets.includes('react')) {
  config.push({
    input: 'src/react/index.ts',
    // "use client" lets React Server Components frameworks (Next.js App Router)
    // import the editor directly; other bundlers ignore it.
    output: { file: 'dist/react.js', format: 'esm', sourcemap: true, banner: "'use client';" },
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

export default config;
