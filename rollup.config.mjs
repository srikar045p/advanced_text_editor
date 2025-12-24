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

const targets = process.env.TARGET ? [process.env.TARGET] : ['core', 'react'];

const config = [];

if (targets.includes('core')) {
  config.push({
    input: 'src/core/index.ts',
    output: {
      file: 'dist/core.js',
      format: 'esm',
      sourcemap: true,
    },
    plugins,
  });
}

if (targets.includes('react')) {
  config.push({
    input: 'src/react/index.ts',
    output: {
      file: 'dist/react.js',
      format: 'esm',
      sourcemap: true,
    },
    plugins,
    external: ['react', 'react-dom'],
  });
}

export default config;
