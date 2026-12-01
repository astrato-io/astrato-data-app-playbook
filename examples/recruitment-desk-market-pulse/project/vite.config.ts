import { defineConfig } from 'vite';

// `astrato dev` passes its own --host/--port; each app keeps its own dep-optimizer cache.
export default defineConfig({ cacheDir: '.vite', build: { target: 'es2022' } });
