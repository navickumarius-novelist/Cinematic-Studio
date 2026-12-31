import { isCinematic } from '../src/data/check';
import type { KeepRequest, SaveRequest } from '../src/saving/messages';
import { type Database, keep, listVersions, read, save } from './database';

/** The database takes at most 2 MB in one row. */
export const MAX_BYTES = 1_900_000;

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

export const answer = (status: number, body: unknown): Response =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

const isSave = (body: Partial<SaveRequest>): body is SaveRequest =>
  Number.isSafeInteger(body.baseRev) &&
  Number(body.baseRev) >= 0 &&
  isId(body.saveId) &&
  (body.keepReplaced === undefined || typeof body.keepReplaced === 'boolean') &&
  isCinematic(body.data);

const isKeep = (body: Partial<KeepRequest>): body is KeepRequest =>
  isId(body.stateId) && isCinematic(body.data);

/** Answers a request that has already been let in. */
export async function handle(request: Request, db: Database, now = Date.now()): Promise<Response> {
  const [, , collection, id, part, ...rest] = new URL(request.url).pathname.split('/');
  const route = `${request.method} ${part ?? ''}`;
  if (collection !== 'cinematics' || rest.length > 0) return answer(404, { error: 'Not found' });

  if (id === undefined) {
    if (request.method !== 'GET') return answer(405, { error: 'Not allowed' });
    return answer(200, await listVersions(db));
  }
  if (!isId(id)) return answer(404, { error: 'Not found' });

  if (route === 'GET ') {
    const stored = await read(db, id);
    return stored ? answer(200, stored) : answer(404, { error: 'Not found' });
  }
  if (route !== 'PUT ' && route !== 'POST states') return answer(405, { error: 'Not allowed' });

  // Another website cannot send this type without the browser asking first, and it is refused then.
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
    return answer(415, { error: 'Expected JSON' });
  }
  // Turned away before it is read, when the sender says how much it is.
  if (Number(request.headers.get('Content-Length')) > MAX_BYTES) {
    return answer(413, { error: 'Too large' });
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BYTES) return answer(413, { error: 'Too large' });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  if (typeof body !== 'object' || body === null) return answer(400, { error: 'Not valid' });

  if (route === 'POST states') {
    if (!isKeep(body)) return answer(400, { error: 'Not valid' });
    await keep(db, id, body, now);
    return answer(200, {});
  }
  if (!isSave(body)) return answer(400, { error: 'Not valid' });
  const saved = await save(db, id, body, now);
  if (saved) return answer(200, saved);
  const current = await read(db, id);
  return current ? answer(409, current) : answer(404, { error: 'Not found' });
}
