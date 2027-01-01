import type { IncomingMessage } from 'node:http';

import type { Plugin } from 'vite';
import type { PlatformProxy } from 'wrangler';

import type { Database } from './database';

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
 * Saving on this computer, for `npm run dev`: the same service on a database in `.wrangler`, away
 * from the live one. There is no sign-in here, so only this computer is let in.
 */
export function localApi(): Plugin {
  return {
    name: 'local-api',
    apply: 'serve',
    configureServer(server) {
      let platform: Promise<PlatformProxy<{ DB: Database }>> | undefined;
      server.httpServer?.on('close', () => void platform?.then((running) => running.dispose()));
      server.middlewares.use(async (message, response, next) => {
        if (!message.url?.startsWith('/api/')) return next();
        if (!LOOPBACK.has(message.socket.remoteAddress ?? '')) {
          response.writeHead(403).end();
          return;
        }
        try {
          platform ??= import('wrangler').then((wrangler) => wrangler.getPlatformProxy());
          const { handle } = (await server.ssrLoadModule('/worker/api.ts')) as typeof import('./api');
          const result = await handle(await toRequest(message), (await platform).env.DB);
          response.writeHead(result.status, Object.fromEntries(result.headers));
          response.end(await result.text());
        } catch (error) {
          next(error);
        }
      });
    },
  };
}
