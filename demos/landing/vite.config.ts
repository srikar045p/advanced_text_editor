import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The demo site's home page, served at / (see demos/README.md).
export default defineConfig({
  base: '/',
  plugins: [react()],
});
