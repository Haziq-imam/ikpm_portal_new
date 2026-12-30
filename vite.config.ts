import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Runs the Vercel functions in api/ under "npm run dev", so localhost needs no deployment. */
function localApi(): Plugin {
  return {
    name: 'local-api',
    apply: 'serve',
    configureServer(server) {
      // Server-only settings (no VITE_ prefix) stay in this Node process; the browser never gets them
      for (const [key, value] of Object.entries(loadEnv(server.config.mode, server.config.root, ''))) {
        process.env[key] ??= value;
      }
      server.middlewares.use('/api', async (req: IncomingMessage, res: ServerResponse, next) => {
        const name = (req.url || '').split('?')[0].slice(1);
        if (!/^[a-z-]+$/.test(name)) return next();
        const reply = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(body));
        };
        try {
          const handler = (await server.ssrLoadModule(`/api/${name}.ts`)).default;
          let raw = '';
          for await (const chunk of req) raw += chunk;
          let status = 200;
          const response = {
            status(code: number) { status = code; return response; },
            json(body: unknown) { reply(status, body); },
            setHeader(header: string, value: string) { res.setHeader(header, value); },
          };
          await handler({ method: req.method, headers: req.headers, body: raw ? JSON.parse(raw) : {} }, response);
        } catch (error) {
          reply(500, { error: error instanceof Error ? error.message : 'Server function failed' });
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApi()],
});
