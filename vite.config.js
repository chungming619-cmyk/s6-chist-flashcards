import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' 使用相對路徑，方便部署到 GitHub Pages 子路徑（/repo-name/）或 Netlify 根目錄
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
