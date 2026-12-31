import type { KeepRequest, SaveRequest, Stored, Version } from './messages';

/** Why the saving service could not be used. */
export type Trouble = 'offline' | 'signedOut' | 'failed';

export class ServiceError extends Error {
  constructor(readonly trouble: Trouble) {
    super(trouble);
  }
}

export type SaveResult =
  | { kind: 'saved'; stored: Stored }
  | { kind: 'refused'; current: Stored }
  | { kind: 'missing' };

export interface Service {
  list(): Promise<Version[]>;
  read(id: string): Promise<Stored | undefined>;
  save(id: string, change: SaveRequest): Promise<SaveResult>;
  keep(id: string, state: KeepRequest): Promise<void>;
}

const TIMEOUT = 20_000;

async function ask(path: string, expected: number[], method = 'GET', body?: unknown) {
  let response: Response;
  try {
    response = await fetch(`/api/cinematics${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      // An ended sign-in answers by sending the browser to the sign-in page, which only a whole
      // page can follow.
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch (error) {
    // Too slow is not the same as no connection, and must not hold up the other cinematics.
    const tooSlow = error instanceof DOMException && error.name === 'TimeoutError';
    throw new ServiceError(tooSlow ? 'failed' : 'offline');
  }
  if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 403) {
    throw new ServiceError('signedOut');
  }
  if (!expected.includes(response.status)) throw new ServiceError('failed');
  try {
    return { status: response.status, body: await response.json() };
  } catch {
    // Cut off half way, or not an answer from the service at all.
    throw new ServiceError('failed');
  }
}

export const service: Service = {
  list: async () => (await ask('', [200])).body,
  read: async (id) => {
    const { status, body } = await ask(`/${id}`, [200, 404]);
    return status === 200 ? body : undefined;
  },
  save: async (id, change) => {
    const { status, body } = await ask(`/${id}`, [200, 404, 409], 'PUT', change);
    if (status === 200) return { kind: 'saved', stored: body };
    return status === 409 ? { kind: 'refused', current: body } : { kind: 'missing' };
  },
  keep: async (id, state) => {
    await ask(`/${id}/states`, [200], 'POST', state);
  },
};
