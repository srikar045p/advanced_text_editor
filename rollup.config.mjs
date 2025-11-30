import typescript from '@rollup/plugin-typescript';
import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import peerDepsExternal from 'rollup-plugin-peer-deps-external';
import postcss from 'rollup-plugin-postcss';

const plugins = [
  peerDepsExternal(),
  resolve(),
  commonjs(),
  postcss({
    extract: 'editor.css', // Extract to file
    minimize: true,
  }),
  typescript({
    tsconfig: './tsconfig.json',
  }),
];

export default [
  // Core
  {
    input: 'src/core/index.ts',
    output: {
      file: 'dist/core.js',
      format: 'esm',
      sourcemap: true,
    },
    plugins,
  },
  // React
  {
    input: 'src/react/index.ts',
    output: {
      file: 'dist/react.js',
      format: 'esm',
      sourcemap: true,
    },
    plugins,
    external: ['react', 'react-dom'],
  },
  // Angular
  {
    input: 'src/angular/index.ts',
    output: {
      file: 'dist/angular.js',
      format: 'esm',
      sourcemap: true,
    },
    plugins,
    external: ['@angular/core', '@angular/common', '@angular/forms', 'rxjs'],
  },
];
