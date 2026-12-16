import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// Served by the Rally Next app at /plan-board (built into ../public/plan-board).
export default defineConfig({
  plugins: [react()],
  base: '/plan-board/',
  build: { outDir: '../public/plan-board', emptyOutDir: true },
});
