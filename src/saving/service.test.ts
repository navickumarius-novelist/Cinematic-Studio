import { afterEach, describe, expect, it, vi } from 'vitest';

import { service } from './service';

const answerWith = (answer: () => Response) => vi.stubGlobal('fetch', async () => answer());
const fails = (error: Error) =>
  vi.stubGlobal('fetch', async () => {
    throw error;
  });
afterEach(() => vi.unstubAllGlobals());

describe('why the service cannot be used', () => {
  it('tells no connection, an ended sign-in and a failure apart', async () => {
    fails(new TypeError('Failed to fetch'));
    await expect(service.list()).rejects.toMatchObject({ trouble: 'offline' });
    fails(new DOMException('Too slow', 'TimeoutError'));
    await expect(service.list()).rejects.toMatchObject({ trouble: 'failed' });
    answerWith(() => Response.json({}, { status: 401 }));
    await expect(service.list()).rejects.toMatchObject({ trouble: 'signedOut' });
    answerWith(() => ({ type: 'opaqueredirect', status: 0 }) as Response);
    await expect(service.list()).rejects.toMatchObject({ trouble: 'signedOut' });
    answerWith(() => Response.json({}, { status: 503 }));
    await expect(service.list()).rejects.toMatchObject({ trouble: 'failed' });
    answerWith(() => new Response('[{"id":'));
    await expect(service.list()).rejects.toMatchObject({ trouble: 'failed' });
  });
});
