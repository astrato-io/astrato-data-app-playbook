import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  cacheDir: '.vite',
  build: { target: 'es2022' },
});
