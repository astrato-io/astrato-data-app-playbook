import { defineConfig, loadEnv, type Plugin } from 'vite';

/**
 * The chat's route to OpenAI (src/chat.ts). The browser's OpenAI client points at `/_openai/v1`;
 * this dev-server middleware adds the API key and forwards to the OpenAI API, so the key stays in
 * `.env.local` on this machine and never reaches the page. Dev only: a published app has no
 * server, so the chat reports that it is unavailable there.
 */
const openaiProxy = (apiKey: string | undefined): Plugin => ({
  name: 'openai-proxy',
  configureServer(server) {
    server.middlewares.use('/_openai', async (req, res) => {
      if (!apiKey) {
        res.statusCode = 503;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ error: { type: 'no_api_key', code: 'no_api_key', message: 'Add OPENAI_API_KEY to airbnb-explorer/.env.local and restart astrato dev.' } }));
        return;
      }
      // Only chat completions: this is not a general-purpose proxy.
      if (req.method !== 'POST' || !req.url?.startsWith('/v1/chat/completions')) {
        res.statusCode = 404;
        res.end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const headers: Record<string, string> = { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` };
      try {
        const upstream = await fetch(`https://api.openai.com${req.url}`, { method: 'POST', headers, body: Buffer.concat(chunks) });
        res.statusCode = upstream.status;
        // fetch has already decoded the body, so its encoding and length no longer apply.
        upstream.headers.forEach((value, name) => {
          if (!['content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(name)) res.setHeader(name, value);
        });
        res.end(Buffer.from(await upstream.arrayBuffer()));
      } catch (error) {
        res.statusCode = 502;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ error: { type: 'proxy_error', code: 'proxy_error', message: String(error) } }));
      }
    });
  },
});

// `astrato dev` passes its own --host/--port/--strictPort, so the port is not pinned here.
// Each app keeps its own dep-optimizer cache: apps that share a symlinked node_modules would
// otherwise share `node_modules/.vite`, and a second dev server hangs the first with no error.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    cacheDir: '.vite',
    build: { target: 'es2022' },
    plugins: [openaiProxy(env.OPENAI_API_KEY || process.env.OPENAI_API_KEY)],
  };
});
