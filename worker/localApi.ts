import type { IncomingMessage } from 'node:http';

import type { Plugin } from 'vite';
import type { PlatformProxy } from 'wrangler';

import type { Stores } from './serve';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

async function toRequest(message: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const chunk of message) chunks.push(chunk);
  const headers = new Headers({ 'Content-Type': message.headers['content-type'] ?? '' });
  for (const [name, value] of Object.entries(message.headers)) {
    if (/^(origin|mcp-.*)$/.test(name) && typeof value === 'string') headers.set(name, value);
  }
  return new Request(`http://localhost${message.url}`, {
    method: message.method,
    headers,
    body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
  });
}

/**
 * Saving on this computer, for `npm run dev`: the same service on a database and files in `.wrangler`, away
 * from the live one. There is no sign-in here, so only this computer is let in.
 */
export function localApi(): Plugin {
  return {
    name: 'local-api',
    apply: 'serve',
    configureServer(server) {
      let platform: Promise<PlatformProxy<Stores & Record<string, unknown>>> | undefined;
      server.httpServer?.on('close', () => void platform?.then((running) => running.dispose()));
      server.middlewares.use(async (message, response, next) => {
        if (!message.url?.startsWith('/api/')) return next();
        if (!LOOPBACK.has(message.socket.remoteAddress ?? '')) {
          response.writeHead(403).end();
          return;
        }
        try {
          platform ??= import('wrangler').then((wrangler) => wrangler.getPlatformProxy<Stores & Record<string, unknown>>());
          const { serve } = (await server.ssrLoadModule('/worker/serve.ts')) as typeof import('./serve');
          const result = await serve(await toRequest(message), (await platform).env);
          response.writeHead(result.status, Object.fromEntries(result.headers));
          response.end(Buffer.from(await result.arrayBuffer()));
        } catch (error) {
          next(error);
        }
      });
    },
  };
}
