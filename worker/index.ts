import { type AccessSettings, isSignedIn } from './access';
import { answer } from './http';
import { type Stores, serve } from './serve';

type Settings = AccessSettings & Stores;

/** Runs on Cloudflare for every address under /api; everything else is a plain file. */
export default {
  async fetch(request: Request, settings: Settings): Promise<Response> {
    if (!new URL(request.url).pathname.startsWith('/api/')) return answer(404, { error: 'Not found' });
    if (!(await isSignedIn(request, settings))) return answer(401, { error: 'Not signed in' });
    try {
      return await serve(request, settings);
    } catch (error) {
      console.error(error);
      return answer(503, { error: 'Saving is not available right now' });
    }
  },
};
