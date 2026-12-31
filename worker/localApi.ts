import type { IncomingMessage } from 'node:http';

import type { Plugin } from 'vite';
import type { PlatformProxy } from 'wrangler';

import type { Database } from './database';

async function toRequest(message: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const chunk of message) chunks.push(chunk);
  return new Request(`http://localhost${message.url}`, {
    method: message.method,
    headers: { 'Content-Type': message.headers['content-type'] ?? '' },
    body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
  });
}

/**
 * Saving on this computer, for `npm run dev`: the same service on a database in `.wrangler`, away
 * from the live one. There is no sign-in here, because only this computer can reach it.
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
