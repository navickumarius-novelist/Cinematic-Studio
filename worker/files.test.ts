import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getPlatformProxy, type PlatformProxy } from 'wrangler';

import { MAX_PICTURE, MAX_SOUND } from '../src/data/files';
import { type Database, rows } from './database';
import { type Bucket, handleFiles } from './files';
import worker from './index';
import type { Images } from './shrink';

// The real storage software, running on this computer and forgotten afterwards.
let platform: PlatformProxy<{ DB: Database; FILES: Bucket; IMAGES: Images }>;
let db: Database;
let bucket: Bucket;
beforeAll(async () => {
  platform = await getPlatformProxy({ persist: false });
  db = platform.env.DB;
  bucket = platform.env.FILES;
}, 60_000);
afterAll(() => platform.dispose());

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (size = 100) => {
  const content = new Uint8Array(size);
  content.set(PNG);
  return content;
};
let id: string;
beforeEach(async () => {
  id = crypto.randomUUID();
  await rows(db, 'DELETE FROM files');
});

const send = (method: string, name = id, body?: BodyInit, { room = 1_000_000_000, to = bucket } = {}) =>
  handleFiles(new Request(`http://studio/api/files/${name}`, { method, body }), { db, bucket: to, room }, 1);
const counted = async () => (await rows<{ id: string }>(db, 'SELECT id FROM files')).map((row) => row.id);

describe('files', () => {
  it('gives back what was stored, as what it really is', async () => {
    expect((await send('PUT', id, png())).status).toBe(200);
    const got = await send('GET');
    expect(got.headers.get('Content-Type')).toBe('image/png');
    expect(got.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(got.headers.get('Cache-Control')).toContain('private');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(png());
  });

  it('gives back a sound as a sound', async () => {
    const sound = new TextEncoder().encode('RIFF1234WAVEfmt ');
    expect((await send('PUT', id, sound)).status).toBe(200);
    const got = await send('GET');
    expect(got.headers.get('Content-Type')).toBe('audio/wav');
    expect(got.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('takes only pictures and sounds, whatever they are called', async () => {
    const page = new Blob(['<script>alert(1)</script>'], { type: 'image/png' });
    expect((await send('PUT', id, page)).status).toBe(415);
    expect((await send('PUT', id, new Uint8Array())).status).toBe(415);
    expect(await counted()).toEqual([]);
  });

  it('takes a picture of 14 MB and a sound of 30 MB, and nothing larger', async () => {
    expect((await send('PUT', id, png(MAX_PICTURE))).status).toBe(200);
    expect((await send('PUT', crypto.randomUUID(), png(MAX_PICTURE + 1))).status).toBe(413);
    const mp3 = (size: number) => {
      const content = new Uint8Array(size);
      content.set([0x49, 0x44, 0x33]);
      return content;
    };
    expect((await send('PUT', crypto.randomUUID(), mp3(MAX_SOUND))).status).toBe(200);
    expect((await send('PUT', crypto.randomUUID(), mp3(MAX_SOUND + 1))).status).toBe(413);
  });

  it('stops when there is no room left', async () => {
    expect((await send('PUT', id, png(60), { room: 100 })).status).toBe(200);
    const refused = crypto.randomUUID();
    expect((await send('PUT', refused, png(60), { room: 100 })).status).toBe(507);
    expect((await send('GET', refused)).status).toBe(404);
    expect((await send('PUT', refused, png(40), { room: 100 })).status).toBe(200);
  });

  it('counts a file that is sent twice once, and never changes it', async () => {
    await send('PUT', id, png(60), { room: 100 });
    expect((await send('PUT', id, png(60), { room: 100 })).status).toBe(200);
    expect((await send('PUT', id, png(30), { room: 100 })).status).toBe(409);
    expect((await (await send('GET')).arrayBuffer()).byteLength).toBe(60);
    expect(await counted()).toEqual([id]);
  });

  it('keeps counting a file whose storing failed, because it may be there, and takes it later', async () => {
    const broken: Bucket = {
      head: () => Promise.resolve(null),
      get: () => Promise.resolve(null),
      put: async (...stored) => {
        await bucket.put(...stored);
        throw new Error('The answer got lost');
      },
    };
    await expect(send('PUT', id, png(), { to: broken })).rejects.toThrow();
    expect(await counted()).toEqual([id]);
    expect((await send('PUT', id, png())).status).toBe(200);
    expect(await counted()).toEqual([id]);
  });

  it('knows only its own names and ways', async () => {
    expect((await send('GET')).status).toBe(404);
    expect((await send('GET', '../secrets')).status).toBe(404);
    expect((await send('PUT', 'picture.png', png())).status).toBe(404);
    expect((await send('DELETE')).status).toBe(405);
  });

  it('is closed to whoever is not signed in', async () => {
    const settings = { DB: db, FILES: bucket, IMAGES: platform.env.IMAGES, FILE_ROOM_MB: '9000', ACCESS_TEAM: 'https://a.test', ACCESS_AUDIENCE: 'a' };
    await send('PUT', id, png());
    for (const method of ['GET', 'PUT']) {
      const request = new Request(`http://studio/api/files/${id}`, { method, body: method === 'PUT' ? png() : undefined });
      expect((await worker.fetch(request, settings)).status).toBe(401);
    }
  });
});
