import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getPlatformProxy, type PlatformProxy } from 'wrangler';

import { type Cinematic, newCinematic } from '../src/data/cinematic';
import type { SaveRequest, Stored } from '../src/saving/messages';
import { handle } from './api';
import { type Database, KEEP_EVERY } from './database';
import { MAX_BYTES } from './http';

// The real database software, running on this computer and forgotten afterwards.
let platform: PlatformProxy<{ DB: Database }>;
let db: Database;
beforeAll(async () => {
  platform = await getPlatformProxy({ persist: false });
  db = platform.env.DB;
}, 60_000);
afterAll(() => platform.dispose());

const START = 1_000_000_000;
let id: string;
beforeEach(() => {
  id = crypto.randomUUID();
});

const send = (method: string, path: string, body?: unknown, now = START, type = 'application/json') =>
  handle(
    new Request(`http://studio/api/cinematics${path}`, {
      method,
      headers: { 'Content-Type': type },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    }),
    db,
    now,
  );
const put = (baseRev: number, name: string, now = START, more: Partial<SaveRequest> = {}) =>
  send('PUT', `/${id}`, { baseRev, saveId: crypto.randomUUID(), data: newCinematic(name, ''), ...more }, now);
const current = async () => (await (await send('GET', `/${id}`)).json()) as Stored;
const keptNames = async () => {
  const [result] = await db.batch([
    db.prepare('SELECT data FROM states WHERE cinematic_id = ? ORDER BY kept_at, rowid').bind(id),
  ]);
  return (result?.results as { data: string }[]).map((row) => (JSON.parse(row.data) as Cinematic).name);
};

describe('saving', () => {
  it('stores a new cinematic and lists it', async () => {
    expect((await put(0, 'Boats')).status).toBe(200);
    expect(await current()).toMatchObject({ id, rev: 1, changedAt: START, data: { name: 'Boats' } });
    expect(await (await send('GET', '')).json()).toContainEqual({ id, rev: 1, saveId: (await current()).saveId });
  });

  it('refuses a change made to an older version and shows the stored one', async () => {
    await put(0, 'Boats');
    await put(1, 'From the phone');
    const refused = await put(1, 'From the computer');
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ rev: 2, data: { name: 'From the phone' } });
    expect((await current()).data.name).toBe('From the phone');
    expect(await keptNames()).toEqual(['Boats']);
  });

  it('lets only one of two changes made at the same moment through', async () => {
    await put(0, 'Boats');
    const statuses = (await Promise.all([put(1, 'One'), put(1, 'Two')])).map(({ status }) => status);
    expect(statuses.sort()).toEqual([200, 409]);
  });

  it('does not create the same cinematic twice', async () => {
    await put(0, 'Boats');
    expect((await put(0, 'Other')).status).toBe(409);
  });

  it('says so when the cinematic is not there', async () => {
    expect((await put(3, 'Boats')).status).toBe(404);
    expect((await send('GET', `/${id}`)).status).toBe(404);
  });
});

describe('earlier states', () => {
  it('keeps one for about every ten minutes of work', async () => {
    await put(0, 'A');
    await put(1, 'B', START + 1);
    await put(2, 'C', START + 2);
    await put(3, 'D', START + 1 + KEEP_EVERY);
    await put(4, 'E', START + 2 + KEEP_EVERY);
    expect(await keptNames()).toEqual(['A', 'C']);
  });

  it('always keeps the replaced one when asked', async () => {
    await put(0, 'A');
    await put(1, 'B', START + 1);
    await put(2, 'C', START + 2, { keepReplaced: true });
    expect(await keptNames()).toEqual(['A', 'B']);
  });

  it('keeps a version that was not picked, once', async () => {
    await put(0, 'A');
    const kept = { stateId: crypto.randomUUID(), data: newCinematic('Not picked', '') };
    await send('POST', `/${id}/states`, kept);
    expect((await send('POST', `/${id}/states`, kept)).status).toBe(200);
    await put(1, 'B', START + 1);
    expect(await keptNames()).toEqual(['Not picked', 'A']);
  });
});

describe('wrong requests', () => {
  it('stores nothing that is not a cinematic', async () => {
    const good = newCinematic('Boats', '');
    const palette = { sky: 'url(//x)', haze: '#000000', ground: '#000000' };
    for (const data of [
      undefined,
      {},
      { ...good, name: ' ' },
      { ...good, name: 'x'.repeat(201) },
      { ...good, duration: -1 },
      { ...good, duration: 1e20 },
      { ...good, shots: [{ id: '01A', start: 0, duration: 1, palette }] },
      { ...good, lines: 'none' },
      { ...good, pauses: [{ start: 0, duration: 3 }] },
    ]) {
      expect((await put(0, '', START, { data: data as Cinematic })).status).toBe(400);
    }
    for (const body of ['{', 'null', '[]']) expect((await send('PUT', `/${id}`, body)).status).toBe(400);
    expect((await send('GET', `/${id}`)).status).toBe(404);
  });

  it('takes what a script can hold, and cinematics made before it could', async () => {
    const colours = { sky: '#29292d', haze: '#29292d', ground: '#29292d' };
    const shot = { id: '01A', start: 0, duration: 4, palette: colours };
    const data = {
      ...newCinematic('Boats', ''),
      shots: [shot, { ...shot, start: 4, description: 'A river at dawn.' }],
      pauses: [{ start: 1, duration: 3, text: 'Only the water.' }],
    };
    expect((await put(0, '', START, { data })).status).toBe(200);
    expect(await (await send('GET', `/${id}`)).json()).toMatchObject({ data });
  });

  it('refuses too much, the wrong type, and unknown addresses', async () => {
    expect((await send('PUT', `/${id}`, 'x'.repeat(MAX_BYTES + 1))).status).toBe(413);
    expect((await send('PUT', `/${id}`, '{}', START, 'text/plain')).status).toBe(415);
    expect((await send('DELETE', `/${id}`)).status).toBe(405);
    expect((await send('POST', '')).status).toBe(405);
    expect((await send('GET', '/not-an-id')).status).toBe(404);
    expect((await send('GET', `/${id}/states/more`)).status).toBe(404);
  });
});
