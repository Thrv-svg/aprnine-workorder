import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vercel (aprninebordirsistem.vercel.app) melayani dari root '/'.
// GitHub Pages (cadangan) melayani dari subfolder '/aprnine-workorder/'.
export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === 'build' && !process.env.VERCEL ? '/aprnine-workorder/' : '/',
}));
