import { defineConfig } from 'vite';

// `astrato dev` passes its own --host/--port/--strictPort, so the port is not pinned here.
// Each app keeps its own dep-optimizer cache: apps that share a symlinked node_modules would
// otherwise share `node_modules/.vite`, and a second dev server hangs the first with no error.
export default defineConfig({
  cacheDir: '.vite',
  build: { target: 'es2022' },
});
