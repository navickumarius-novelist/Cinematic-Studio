import { type AccessSettings, isSignedIn } from './access';
import { handle } from './api';
import type { Database } from './database';
import { answer } from './http';

interface Settings extends AccessSettings {
  DB: Database;
}

/** Runs on Cloudflare for every address under /api; everything else is a plain file. */
export default {
  async fetch(request: Request, settings: Settings): Promise<Response> {
    if (!new URL(request.url).pathname.startsWith('/api/')) return answer(404, { error: 'Not found' });
    if (!(await isSignedIn(request, settings))) return answer(401, { error: 'Not signed in' });
    try {
      return await handle(request, settings.DB);
    } catch (error) {
      console.error(error);
      return answer(503, { error: 'Saving is not available right now' });
    }
  },
};
