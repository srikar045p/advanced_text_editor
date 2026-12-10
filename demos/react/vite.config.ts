import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Production builds are served under /react/ on the demo site (see demos/README.md).
// The dev server uses / so `npm run dev` and StackBlitz open the app directly.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/react/' : '/',
  plugins: [react()],
}));
