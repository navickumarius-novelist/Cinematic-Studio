import { crc32, deflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlatformProxy, type PlatformProxy } from 'wrangler';

import { type Cinematic, newCinematic } from '../src/data/cinematic';
import { MAX_PICTURE, MAX_SOUND, pictureSize } from '../src/data/files';
import { sampleCinematic } from '../src/data/sample';
import type { Stored } from '../src/saving/messages';
import { handle } from './api';
import { type Database, read, rows } from './database';
import { type Bucket } from './files';
import worker from './index';
import { MAX_MESSAGE, handleMcp } from './mcp';
import type { Images } from './shrink';

// The real database software, running on this computer and forgotten afterwards.
let platform: PlatformProxy<{ DB: Database; FILES: Bucket; IMAGES: Images }>;
let db: Database;
let bucket: Bucket;
let images: Images;
let room = 1_000_000_000;
beforeAll(async () => {
  platform = await getPlatformProxy({ persist: false });
  db = platform.env.DB;
  bucket = platform.env.FILES;
  images = platform.env.IMAGES;
}, 60_000);
afterAll(() => platform.dispose());

const NOW = 1_000_000_000;
const ADDRESS = 'https://studio.test/api/mcp';
const post = (body: unknown, headers: Record<string, string> = {}, from = db) =>
  handleMcp(
    new Request(ADDRESS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    { db: from, bucket, room, images },
    NOW,
  );
const ask = async (method: string, params?: object, headers?: Record<string, string>) => {
  const response = await post({ jsonrpc: '2.0', id: 1, method, params }, headers);
  return { status: response.status, ...((await response.json()) as { result?: any; error?: any }) }; // eslint-disable-line @typescript-eslint/no-explicit-any
};
const call = async (name: string, args: object = {}) => {
  const { result } = await ask('tools/call', { name, arguments: args });
  const text: string = result.content[0].text;
  return { isError: result.isError as boolean, text, data: result.isError ? undefined : JSON.parse(text) };
};
/** Saves as the app does. */
const put = (id: string, baseRev: number, data: Cinematic) =>
  handle(
    new Request(`https://studio.test/api/cinematics/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseRev, saveId: crypto.randomUUID(), data }),
    }),
    db,
    NOW,
  );
const stored = async (id: string) => (await read(db, id)) as Stored;
const kept = async (id: string) => {
  const [result] = await db.batch([
    db.prepare('SELECT data FROM states WHERE cinematic_id = ? ORDER BY rowid').bind(id),
  ]);
  return (result?.results as { data: string }[]).map(({ data }) => JSON.parse(data) as Cinematic);
};

let id: string;
beforeEach(async () => {
  id = crypto.randomUUID();
  await put(id, 0, { ...sampleCinematic, name: id });
});

describe('the protocol', () => {
  it('greets assistants that begin with "initialize"', async () => {
    const hello = (protocolVersion: unknown) => ask('initialize', { protocolVersion, capabilities: {} });
    expect((await hello('2025-06-18')).result).toMatchObject({
      protocolVersion: '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'cinematic-studio' },
    });
    expect((await hello('1999-01-01')).result.protocolVersion).toBe('2025-11-25');
    expect((await hello(undefined)).result.protocolVersion).toBe('2025-11-25');
    expect((await ask('ping')).result).toEqual({});
    const told = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect([told.status, await told.text()]).toEqual([202, '']);
  });

  it('answers assistants that say their version in every request', async () => {
    const version = '2026-07-28';
    const _meta = {
      'io.modelcontextprotocol/protocolVersion': version,
      'io.modelcontextprotocol/clientCapabilities': {},
    };
    const headers = (method: string, name?: string) => ({
      'MCP-Protocol-Version': version,
      'Mcp-Method': method,
      ...(name && { 'Mcp-Name': name }),
    });
    const found = await ask('server/discover', { _meta }, headers('server/discover'));
    expect(found.result).toMatchObject({ resultType: 'complete', cacheScope: 'private', capabilities: { tools: {} } });
    expect(found.result.supportedVersions).toContain(version);
    expect((await ask('tools/list', { _meta }, headers('tools/list'))).result).toMatchObject({ resultType: 'complete' });

    const list = { name: 'list_cinematics', _meta };
    const plain = await ask('tools/call', list, headers('tools/call', 'list_cinematics'));
    expect(plain.result).toMatchObject({ resultType: 'complete', isError: false });
    const wrapped = `=?base64?${btoa('list_cinematics')}?=`;
    expect((await ask('tools/call', list, headers('tools/call', wrapped))).status).toBe(200);

    const refused = async (method: string, params: object, sent: Record<string, string>) => {
      const { status, error } = await ask(method, params, sent);
      return [status, error.code];
    };
    expect(await refused('tools/call', list, headers('tools/call', 'remove_parts'))).toEqual([400, -32020]);
    expect(await refused('tools/call', list, headers('tools/call'))).toEqual([400, -32020]);
    expect(await refused('tools/list', { _meta }, headers('tools/call'))).toEqual([400, -32020]);
    expect(await refused('tools/list', { _meta }, {})).toEqual([400, -32020]);
    expect(await refused('tools/list', {}, headers('tools/list'))).toEqual([400, -32602]);
    expect(await refused('ping', { _meta }, headers('ping'))).toEqual([404, -32601]);
    const next = { ..._meta, 'io.modelcontextprotocol/protocolVersion': '2030-01-01' };
    expect(await refused('tools/list', { _meta: next }, {})).toEqual([400, -32022]);
    expect(await refused('tools/list', {}, { 'MCP-Protocol-Version': '2030-01-01' })).toEqual([400, -32022]);
  });

  it('turns away what is not a question to it', async () => {
    const status = async (body: unknown, headers?: Record<string, string>) => (await post(body, headers)).status;
    const good = { jsonrpc: '2.0', id: 1, method: 'ping' };
    for (const body of ['{', '[]', 'null', '"text"', { id: 1, method: 'ping' }, { ...good, id: {} }, { ...good, id: null }]) {
      expect(await status(body)).toBe(400);
    }
    expect(await status({ ...good, params: [] })).toBe(400);
    expect(await status(good, { 'Content-Type': 'text/plain' })).toBe(415);
    expect(await status(JSON.stringify(good) + ' '.repeat(MAX_MESSAGE))).toBe(413);
    expect(await status(good, { Origin: 'https://elsewhere.test' })).toBe(403);
    expect(await status(good, { Origin: 'null' })).toBe(403);
    expect(await status(good, { Origin: 'https://studio.test' })).toBe(200);
    expect((await ask('resources/list')).error.code).toBe(-32601);
    for (const method of ['GET', 'DELETE']) {
      expect((await handleMcp(new Request(ADDRESS, { method }), { db, bucket, room, images }, NOW)).status).toBe(405);
    }
  });

  it('keeps a stranger out without touching the database', async () => {
    const closed = {
      ACCESS_TEAM: 'https://team',
      ACCESS_AUDIENCE: 'studio',
      FILE_ROOM_MB: '1',
      get FILES(): never {
        throw new Error('The files were asked');
      },
      get IMAGES(): never {
        throw new Error('The pictures were asked');
      },
      get DB(): never {
        throw new Error('The database was asked');
      },
    };
    const attempts: Record<string, string>[] = [{}, { Authorization: 'Bearer x' }, { 'Cf-Access-Jwt-Assertion': 'a.b.c' }];
    for (const headers of attempts) {
      for (const method of ['initialize', 'tools/list', 'server/discover']) {
        const response = await worker.fetch(
          new Request(ADDRESS, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method }),
          }),
          closed,
        );
        expect(response.status).toBe(401);
        expect(await response.text()).not.toContain('cinematic');
      }
    }
  });
});

describe('the tools', () => {
  it('say what they do, and none deletes a cinematic', async () => {
    const { tools } = (await ask('tools/list')).result as {
      tools: { name: string; annotations: Record<string, boolean>; inputSchema: { type: string } }[];
    };
    const hints = tools.map(({ name, annotations }) => [name, annotations.readOnlyHint, annotations.destructiveHint]);
    expect(hints).toEqual([
      ['list_cinematics', true, false],
      ['read_cinematic', true, false],
      ['create_cinematic', false, false],
      ['edit_script', false, false],
      ['edit_shots', false, false],
      ['look_at_pictures', true, false],
      ['put_picture', false, false],
      ['put_sound', false, false],
      ['remove_parts', false, true],
    ]);
    for (const { inputSchema } of tools) expect(inputSchema.type).toBe('object');
    expect((await ask('tools/call', { name: 'delete_cinematic', arguments: { cinematic: id } })).error.code).toBe(-32602);
    expect((await ask('tools/call', {})).error.code).toBe(-32602);
    const everything = { shots: sampleCinematic.shots.map((_, index) => `s${index + 1}`) };
    expect((await call('remove_parts', { cinematic: id, revision: 1, ...everything })).text).toMatch('last shot');
    expect((await stored(id)).rev).toBe(1);
  });

  it('create a story, list it and read it', async () => {
    const name = `Story ${id}`;
    const chapters = [{ title: 'Viena', shots: [{ description: 'Ąžuolas.', rows: [{ kind: 'line', text: 'Labas, pasauli!' }] }] }];
    const made = await call('create_cinematic', { name, description: 'Trumpa.', chapters });
    expect(made.data).toMatchObject({ name, revision: 1, chapters: [{ chapter: 'c1', title: 'Viena', shots: ['s1'] }] });
    const { data } = await stored(made.data.cinematic);
    expect(data.lines[0]).toMatchObject({ speaker: 'Narrator', text: 'Labas, pasauli!' });

    const listed = (await call('list_cinematics')).data.cinematics;
    expect(listed.find((one: { name: string }) => one.name === name)).toMatchObject({
      cinematic: made.data.cinematic, description: 'Trumpa.', length: '00:04', shots: 1,
    });
    const told = (await call('read_cinematic', { cinematic: made.data.cinematic })).data;
    expect(told).toMatchObject({
      revision: 1,
      description: 'Trumpa.',
      chapters: [{ shots: [{ shot: 's1', number: '01A', description: 'Ąžuolas.', rows: [{ row: 's1.1', text: 'Labas, pasauli!' }] }] }],
    });
    const again = await call('create_cinematic', { name: name.toUpperCase() });
    expect(again).toMatchObject({ isError: true, text: expect.stringContaining(made.data.cinematic) });
  });

  it('read one chapter of a long cinematic', async () => {
    const { data } = await call('read_cinematic', { cinematic: id, chapter: 'c2' });
    expect(data.chapter).toMatchObject({ title: 'The lamp', shots: expect.any(Array) });
    expect(data.chapters).toHaveLength(4);
    expect((await call('read_cinematic', { cinematic: id, chapter: 'c5' })).text).toMatch('There are 4');
  });

  it('change it, tell what changed, and keep every state before', async () => {
    const first = await call('edit_script', { cinematic: id, revision: 1, change: [{ row: 's1.3', text: 'One.' }] });
    expect(first.data).toMatchObject({ revision: 2 });
    const changed = ({ data }: typeof first) => data.changed_shots.map(({ shot }: { shot: string }) => shot);
    expect(changed(first)).toEqual(['s1']);
    expect(first.data.chapters[1].shots).toEqual(['s5', 's6', 's7', 's8', 's9', 's10']);
    const second = await call('edit_shots', { cinematic: id, revision: 2, change_shots: [{ shot: 's5', title: 'Two' }] });
    expect(second.data).toMatchObject({ revision: 3 });
    const third = await call('remove_parts', { cinematic: id, revision: 3, rows: ['s1.3'] });
    expect(third.data).toMatchObject({ revision: 4 });
    expect([changed(second), changed(third)]).toEqual([['s5'], ['s1']]);
    const before = await kept(id);
    expect(before.map(({ lines }) => lines[0]!.text)).toEqual([sampleCinematic.lines[0]!.text, 'One.', 'One.']);
    expect(before.map(({ shots }) => shots[4]!.title)).toEqual(['Lamp room', 'Lamp room', 'Two']);
    expect(JSON.stringify((await stored(id)).data)).not.toContain('"ref"');
  });

  it('save nothing when nothing changes in a cinematic from before', async () => {
    const shots = sampleCinematic.shots.map((shot) => ({ ...shot, key: undefined }));
    await put(id, 1, { ...sampleCinematic, name: id, shots });
    const { data } = await call('edit_script', { cinematic: id, revision: 2, move: [{ row: 's1.3', after: 's1.2' }] });
    expect(data).toMatchObject({ revision: 2, saved: expect.stringContaining('Nothing') });
    expect((await stored(id)).rev).toBe(2);
  });

  it('tell only about the shots that changed when one gets longer or goes away', async () => {
    const longer = await call('edit_shots', { cinematic: id, revision: 1, change_shots: [{ shot: 's2', length: 20 }] });
    expect(longer.data.changed_shots).toHaveLength(1);
    const fewer = await call('remove_parts', { cinematic: id, revision: 2, shots: ['s2'] });
    expect(fewer.data.changed_shots).toEqual([]);
    expect(fewer.data.chapters[0].shots).toEqual(['s1', 's3', 's4']);
  });

  it('save nothing when nothing changes', async () => {
    const { data } = await call('edit_shots', { cinematic: id, revision: 1, change_shots: [{ shot: 's1', title: 'Empty harbour' }] });
    expect(data).toMatchObject({ revision: 1, saved: expect.stringContaining('Nothing') });
    expect((await stored(id)).rev).toBe(1);
  });

  it('never overwrite what was changed in the studio meanwhile', async () => {
    await put(id, 1, newCinematic('From the phone', ''));
    for (const [tool, change] of [
      ['edit_script', { change: [{ row: 's1.3', text: 'Mine.' }] }],
      ['edit_shots', { change_shots: [{ shot: 's1', title: 'Mine' }] }],
      ['remove_parts', { rows: ['s1.3'] }],
    ] as const) {
      const refused = await call(tool, { cinematic: id, revision: 1, ...change });
      expect(refused).toMatchObject({ isError: true, text: expect.stringContaining('Nothing was saved') });
    }
    expect(await stored(id)).toMatchObject({ rev: 2, data: { name: 'From the phone' } });
  });

  it('let only one of two changes made at the same moment through', async () => {
    const change = (text: string) => call('edit_script', { cinematic: id, revision: 1, change: [{ row: 's1.3', text }] });
    const answers = await Promise.all([change('One.'), change('Two.')]);
    expect(answers.map(({ isError }) => isError).sort()).toEqual([false, true]);
    expect((await stored(id)).rev).toBe(2);
  });

  it('refuse a change as a whole, and say why', async () => {
    const edit = (more: object) => call('edit_script', { cinematic: id, revision: 1, ...more });
    const good = { row: 's1.3', text: 'Good.' };
    expect((await edit({ change: [good, { row: 's99.1', text: 'Bad.' }] })).text).toMatch('no row "s99.1"');
    expect((await edit({ change: [{ row: 's1.3', words: 'Bad.' }] })).text).toMatch('unknown field "words"');
    expect((await edit({ change: Array(51).fill(good) })).text).toMatch('too many');
    expect((await edit({ change: [{ row: 's1.3', text: 'x'.repeat(5001) }] })).text).toMatch('too long');
    expect((await edit({})).text).toMatch('Nothing to change');
    expect((await call('edit_script', { cinematic: id, change: [good] })).text).toMatch('needs "revision"');
    expect((await call('edit_script', { cinematic: 'x', revision: 1, change: [good] })).text).toMatch('no cinematic "x"');
    expect((await call('read_cinematic', { cinematic: "' OR 1=1 --" })).isError).toBe(true);
    expect((await ask('tools/call', { name: 'read_cinematic', arguments: [] })).result.isError).toBe(true);
    expect((await stored(id)).rev).toBe(1);
  });

  it('refuse what would be too large to save', async () => {
    const shots = (await stored(id)).data.shots.map((shot) => ({ ...shot, note: 'x'.repeat(104_000) }));
    await put(id, 1, { ...sampleCinematic, name: id, shots });
    const note = 'x'.repeat(5000);
    const many = { shots: Array.from({ length: 20 }, () => ({ note })) };
    const refused = await call('edit_shots', { cinematic: id, revision: 2, add_shots: [many] });
    expect(refused).toMatchObject({ isError: true, text: expect.stringContaining('too large') });
    expect((await stored(id)).rev).toBe(2);
  });

  it('say so when the database cannot be reached, without its details', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = { prepare: () => { throw new Error('secret detail'); } } as unknown as Database;
    const body = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_cinematics' } };
    const text = await (await post(body, {}, broken)).text();
    expect(text).toMatch('not available right now');
    expect(text).not.toMatch('secret detail');
    quiet.mockRestore();
  });
});

describe('pictures from the chat', () => {
  const ADDRESS = 'https://files.oaiusercontent.com/file?sig=secret';
  /** As much of a PNG as says how large it is, and something that makes it its own. */
  const png = (mark = 1, size = 200) => {
    const bytes = new Uint8Array(size);
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    new DataView(bytes.buffer).setUint32(16, 1536);
    new DataView(bytes.buffer).setUint32(20, 1024);
    bytes[30] = mark;
    return bytes;
  };
  const file = (more: object = {}) => ({ download_url: ADDRESS, file_id: 'file_1', ...more });
  const put = (more: object, revision = 1) => call('put_picture', { cinematic: id, revision, shot: 's2', ...more });
  let asked: string[];
  const chat = (answer: (address: string) => Response) =>
    vi.stubGlobal('fetch', async (address: URL) => {
      asked.push(String(address));
      return answer(String(address));
    });
  beforeEach(async () => {
    asked = [];
    room = 1_000_000_000;
    await rows(db, 'DELETE FROM files');
    chat(() => new Response(png()));
  });
  afterEach(() => void vi.unstubAllGlobals());

  it('tell the assistant which field takes a file, in the form it asks for', async () => {
    const { tools } = (await ask('tools/list')).result;
    const tool = tools.find((one: { name: string }) => one.name === 'put_picture');
    expect(tool._meta).toEqual({ 'openai/fileParams': ['file'] });
    expect(Object.keys(tool.inputSchema.properties.file.properties)).toEqual(['download_url', 'file_id', 'mime_type', 'file_name']);
    expect(tool.inputSchema.properties.file.required).toEqual(['download_url', 'file_id']);
  });

  it('go into a shot, and are stored', async () => {
    const { data } = await put({ file: file({ file_name: 'boat.png', mime_type: null, size: 5 }), prompt: ' A boat. ' });
    const now = (await stored(id)).data;
    const [picture] = now.pictures!;
    expect(picture).toMatchObject({ name: 'boat.png', width: 1536, height: 1024, size: 200, addedAt: NOW, prompt: 'A boat.' });
    expect(now.shots[1]!.picture).toBe(picture!.id);
    expect(data).toEqual({ revision: 2, put_into: 's2' });
    expect(await bucket.head(picture!.file)).not.toBeNull();
    const told = (await call('read_cinematic', { cinematic: id })).data;
    expect(told.pictures).toEqual([{ picture: picture!.id, name: 'boat.png' }]);
    expect(told.chapters[0].shots.map((one: object) => 'picture' in one)).toEqual([false, true, false, false]);
    expect(await kept(id)).toHaveLength(1);
  });

  it('leave the picture that was there before, and give each its own name', async () => {
    await put({ file: file({ file_name: 'boat.png' }) });
    chat(() => new Response(png(2)));
    await put({ file: file({ file_name: 'boat.png' }) }, 2);
    const { shots, pictures } = (await stored(id)).data;
    expect(pictures!.map(({ name }) => name)).toEqual(['boat.png', 'boat (2).png']);
    expect(shots[1]!.picture).toBe(pictures![1]!.id);
    await put({ picture: pictures![0]!.id }, 3);
    expect((await stored(id)).data.shots[1]!.picture).toBe(pictures![0]!.id);
  });

  it('are stored once when the same one is sent again', async () => {
    await put({ file: file() });
    expect((await put({ file: file() }, 2)).data).toMatchObject({ revision: 2, saved: expect.stringContaining('Nothing') });
    expect(await rows(db, 'SELECT id FROM files')).toHaveLength(1);
    expect((await stored(id)).data.pictures).toHaveLength(1);
  });

  it('keep the words that a picture has when it is sent for another shot', async () => {
    await put({ file: file(), prompt: 'First.' });
    await put({ shot: 's3', file: file(), prompt: 'Second.' }, 2);
    const { shots, pictures } = (await stored(id)).data;
    expect(pictures!.map(({ prompt }) => prompt)).toEqual(['First.']);
    expect(shots[2]!.picture).toBe(pictures![0]!.id);
    await put({ shot: 's4', file: null, picture: pictures![0]!.id }, 3);
    expect((await stored(id)).data.shots[3]!.picture).toBe(pictures![0]!.id);
  });

  it('say what to do when they do not arrive', async () => {
    const lost = { isError: true, text: expect.stringContaining('did not arrive') };
    for (const given of [{}, { file: '/mnt/data/image.png' }, { file: null }, { file: {} }, { file: file({ download_url: '/mnt/a.png' }) }]) {
      expect(await put(given)).toMatchObject(lost);
    }
    expect(asked).toEqual([]);
    chat(() => new Response('Gone', { status: 403 }));
    expect(await put({ file: file() })).toMatchObject(lost);
  });

  it('are fetched only from the chat, also when its address leads on', async () => {
    for (const download_url of [
      'https://elsewhere.test/a.png',
      'http://files.oaiusercontent.com/a.png',
      'https://oaiusercontent.com.elsewhere.test/a.png',
      'https://notoaiusercontent.com/a.png',
      'https://files.oaiusercontent.com@elsewhere.test/a.png',
      'https://files.oaiusercontent.com:8443/a.png',
      'https://stranger.blob.core.windows.net/a.png',
      'https://oaisdmntprstranger.blob.core.windows.net/a.png',
      'https://oaisdmntprnortheu2.blob.core.windows.net/a.png',
      'https://a.oaisdmntprnortheu.blob.core.windows.net/a.png',
    ]) {
      expect(await put({ file: file({ download_url }) })).toMatchObject({ isError: true });
    }
    expect(asked).toEqual([]);
    chat(() => new Response(null, { status: 302, headers: { Location: 'https://elsewhere.test/a.png' } }));
    expect((await put({ file: file() })).text).toMatch('not from "elsewhere.test"');
    expect(asked).toEqual([ADDRESS]);
    chat((address) =>
      address === ADDRESS
        ? new Response(null, { status: 302, headers: { Location: 'https://oaisdmntprdenmarkeast.blob.core.windows.net/a.png' } })
        : new Response(png()),
    );
    expect((await put({ file: file() })).isError).toBe(false);
  });

  it.each(['northeu', 'seasia', 'ukwest', 'centralusdr', 'eastus2'])('come from the storage of the chat in %s', async (region) => {
    chat(() => new Response(png()));
    const download_url = `https://oaisdmntpr${region}.blob.core.windows.net/a.png?sig=1`;
    expect(await put({ file: file({ download_url }) })).toMatchObject({ isError: false });
    expect(asked).toEqual([download_url]);
  });

  it('are refused when they are no pictures, too large, or do not fit', async () => {
    chat(() => new Response('<script>alert(1)</script>'));
    expect((await put({ file: file({ mime_type: 'image/png' }) })).text).toMatch('not a picture');
    chat(() => new Response(png().slice(0, 14)));
    expect((await put({ file: file() })).text).toMatch('not a picture');
    chat(() => new Response(png(1, MAX_PICTURE + 1)));
    expect((await put({ file: file() })).text).toMatch('too large');
    chat(() => new Response(png()));
    room = 100;
    expect((await put({ file: file() })).text).toMatch('full');
    expect(await rows(db, 'SELECT id FROM files')).toEqual([]);
    expect((await stored(id)).rev).toBe(1);
  });

  it('are not even fetched for a shot, picture or revision that is not there', async () => {
    expect((await put({ shot: 's99', file: file() })).text).toMatch('no shot "s99"');
    expect((await put({ picture: 'nothing' })).text).toMatch('no picture "nothing"');
    expect((await put({ file: file() }, 7)).text).toMatch('Nothing was saved');
    expect((await put({ file: file(), picture: 'x' })).text).toMatch('not both');
    expect(asked).toEqual([]);
  });

  /** A whole PNG of noise, which hardly gets smaller by itself. */
  const photo = () => {
    const [width, height] = [900, 600];
    const raw = Buffer.alloc((width * 3 + 1) * height);
    for (let at = 0; at < raw.length; at += 65_536) crypto.getRandomValues(raw.subarray(at, at + 65_536));
    // Each line begins with how it is packed: not at all.
    for (let line = 0; line < height; line++) raw[line * (width * 3 + 1)] = 0;
    const part = (kind: string, content: Buffer) => {
      const body = Buffer.concat([Buffer.from(kind), content]);
      const ends = Buffer.alloc(8);
      ends.writeUInt32BE(content.length, 0);
      ends.writeUInt32BE(crc32(body), 4);
      return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)]);
    };
    const head = Buffer.alloc(13);
    head.writeUInt32BE(width, 0);
    head.writeUInt32BE(height, 4);
    head.set([8, 2], 8);
    const parts = [part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))];
    return new Uint8Array(Buffer.concat([Buffer.from(png().subarray(0, 8)), ...parts]));
  };

  it('get a small copy when they are large', async () => {
    const large = photo();
    chat(() => new Response(large));
    await put({ file: file() });
    const [picture] = (await stored(id)).data.pictures!;
    expect(picture).toMatchObject({ width: 900, height: 600, size: large.byteLength, small: expect.any(String) });
    const small = new Uint8Array(await new Response((await bucket.get(picture!.small!))!.body).arrayBuffer());
    expect(pictureSize(small)!.width).toBe(640);
    expect(small.byteLength).toBeLessThan(large.byteLength);
    expect(await rows(db, 'SELECT id FROM files')).toHaveLength(2);
  });

  it('are put in without a small copy when none can be made', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const working = images;
    images = { input: () => { throw new Error('9422'); } };
    const large = photo();
    chat(() => new Response(large));
    expect((await put({ file: file() })).isError).toBe(false);
    const [picture] = (await stored(id)).data.pictures!;
    expect(picture).not.toHaveProperty('small');
    const { text, isError } = await call('look_at_pictures', { cinematic: id, pictures: [picture!.id] });
    expect([isError, text]).toEqual([false, expect.stringContaining('cannot be shown')]);
    images = working;
    quiet.mockRestore();
  });

  it('are put in also when their small copy cannot be stored', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const working = bucket;
    let puts = 0;
    bucket = {
      head: (key) => working.head(key),
      get: (key) => working.get(key),
      put: (...stored) => (++puts === 1 ? working.put(...stored) : Promise.reject(new Error('Storage is away'))),
    };
    const large = photo();
    chat(() => new Response(large));
    const { isError } = await put({ file: file() });
    bucket = working;
    quiet.mockRestore();
    expect([isError, puts]).toEqual([false, 2]);
    expect((await stored(id)).data.pictures![0]).not.toHaveProperty('small');
  });

  it('can still be looked at when nothing can be made smaller any more', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const large = photo();
    chat(() => new Response(large));
    await put({ file: file() });
    const working = images;
    images = { input: () => { throw new Error('9422'); } };
    const { id: picture } = (await stored(id)).data.pictures![0]!;
    const { result } = await ask('tools/call', { name: 'look_at_pictures', arguments: { cinematic: id, pictures: [picture] } });
    images = working;
    quiet.mockRestore();
    expect(result.content[1]).toMatchObject({ type: 'image', mimeType: 'image/webp' });
  });

  it('can be looked at, in small', async () => {
    const large = photo();
    chat(() => new Response(large));
    await put({ file: file({ file_name: 'noise.png' }), prompt: 'Noise.' });
    const { id: picture } = (await stored(id)).data.pictures![0]!;
    const look = (pictures: string[]) => ask('tools/call', { name: 'look_at_pictures', arguments: { cinematic: id, pictures } });
    const { content } = (await look([picture, picture])).result;
    expect(JSON.parse(content[0].text)).toEqual({ pictures: [{ picture, name: 'noise.png', prompt: 'Noise.', image: 1 }] });
    expect(content).toHaveLength(2);
    expect(content[1]).toMatchObject({ type: 'image', mimeType: 'image/jpeg' });
    const seen = Uint8Array.from(atob(content[1].data), (letter) => letter.charCodeAt(0));
    // One alone is not made larger than it is.
    expect(pictureSize(seen)!.width).toBe(900);
    chat(() => new Response(photo()));
    await put({ shot: 's3', file: file(), prompt: 'y'.repeat(5000) }, 2);
    const other = (await stored(id)).data.pictures![1]!.id;
    const two = (await look([picture, other])).result.content;
    const widths = two.slice(1).map(({ data }: { data: string }) =>
      pictureSize(Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0)))!.width,
    );
    expect(widths).toEqual([512, 512]);
    expect(JSON.parse(two[0].text).pictures[1].prompt).toHaveLength(601);
    expect(JSON.parse((await look([other])).result.content[0].text).pictures[0].prompt).toHaveLength(5000);
    expect((await look(['nothing'])).result).toMatchObject({ isError: true });
    expect((await look(Array(5).fill(picture))).result.content[0].text).toMatch('too many');
  });
});

describe('sounds from the chat', () => {
  const ADDRESS = 'https://files.oaiusercontent.com/file?sig=secret';
  let id: string;
  let asked: number;
  /** Silence, as a WAV of 8000 bytes a second. */
  const wav = (seconds: number, mark = 0) => {
    const bytes = Buffer.alloc(44 + seconds * 8000, mark);
    bytes.write('RIFF', 0);
    bytes.write('WAVEfmt ', 8);
    bytes.writeUInt32LE(16, 16);
    bytes.writeUInt32LE(8000, 28);
    bytes.write('data', 36);
    bytes.writeUInt32LE(seconds * 8000, 40);
    return new Uint8Array(bytes);
  };
  const chat = (content: () => Uint8Array<ArrayBuffer>) =>
    vi.stubGlobal('fetch', async () => {
      asked++;
      return new Response(content());
    });
  const put = (row: string, revision = 1, more: object = {}) =>
    call('put_sound', {
      cinematic: id,
      revision,
      row,
      file: { download_url: ADDRESS, file_id: 'file_1', file_name: 'take.wav', ...more },
    });
  beforeEach(async () => {
    asked = 0;
    room = 1_000_000_000;
    await rows(db, 'DELETE FROM files');
    chat(() => wav(9));
    const shots = [
      {
        rows: [
          { kind: 'music', text: 'Theme' },
          { kind: 'line', speaker: 'Ona', text: 'Hello.' },
          { kind: 'effect', text: 'Door' },
          { kind: 'pause', text: 'Waits' },
        ],
      },
      { rows: [{ kind: 'music', continues: true }, { kind: 'line', text: 'Later.' }] },
    ];
    // The same story sent again soon is not made twice.
    id = (await call('create_cinematic', { name: `Sounds ${crypto.randomUUID()}`, chapters: [{ title: 'One', shots }] })).data.cinematic;
  });
  afterEach(() => void vi.unstubAllGlobals());
  const told = async () => (await call('read_cinematic', { cinematic: id })).data.chapters[0].shots;
  const stored = async () => (await read(db, id))!.data;

  it('go onto a line, whose shot becomes long enough', async () => {
    const before = await told();
    const row = before[0].rows.find(({ kind }: { kind: string }) => kind === 'line').row;
    const { data } = await put(row);
    expect(data).toMatchObject({ revision: 2, put_into: row, words: 'Hello.', sound_length: 9 });
    const now = await stored();
    expect(now.sounds).toEqual([expect.objectContaining({ name: 'take.wav', duration: 9, peaks: '', addedAt: NOW })]);
    expect(now.lines[0]).toMatchObject({ duration: 9, voice: { sound: now.sounds![0]!.id, speaker: 'Ona', text: 'Hello.' } });
    expect(now.lines[1]).not.toHaveProperty('voice');
    expect(now.shots[0]!.duration).toBeGreaterThanOrEqual(9);
    expect(await bucket.head(now.sounds![0]!.file)).not.toBeNull();
    const [shot] = await told();
    expect(shot.rows.find(({ kind }: { kind: string }) => kind === 'line')).toMatchObject({ sound: 'take.wav', text: 'Hello.' });
    expect(data.changed_shots).toEqual([shot]);
  });

  it('are called outdated after the words change', async () => {
    const line = async () => (await told())[0].rows.find(({ kind }: { kind: string }) => kind === 'line');
    const { row } = await line();
    await put(row);
    expect(await line()).not.toHaveProperty('outdated');
    await call('edit_script', { cinematic: id, revision: 2, change: [{ row: (await line()).row, text: 'Goodbye.' }] });
    expect(await line()).toMatchObject({ text: 'Goodbye.', outdated: true });
  });

  it('go onto music and effects, and replace what was there', async () => {
    const [{ rows: before }] = await told();
    const rowOf = (kind: string) => before.find((one: { kind: string }) => one.kind === kind).row;
    expect((await put(rowOf('effect'))).isError).toBe(false);
    chat(() => wav(2, 1));
    const [{ rows: after }] = await told();
    await put(after.find((one: { kind: string }) => one.kind === 'effect').row, 2, { file_name: 'door.wav' });
    await put(rowOf('music'), 3, { file_name: 'theme.wav' });
    const now = await stored();
    expect(now.effects).toEqual([expect.objectContaining({ name: 'Door', duration: 2 })]);
    expect(now.sounds!.map(({ name }) => name).sort()).toEqual(['door.wav', 'theme.wav']);
    // What goes on plays the same file, and says so by going on.
    expect(new Set(now.music.map(({ sound }) => sound)).size).toBe(1);
    const shots = await told();
    expect(shots[0].rows.find((one: { kind: string }) => one.kind === 'music')).toMatchObject({ text: 'Theme', sound: 'theme.wav' });
    expect(shots[1].rows.find((one: { kind: string }) => one.kind === 'music')).not.toHaveProperty('sound');
  });

  it('are told apart when they are equally long and silent at both ends', async () => {
    const [{ rows: before }] = await told();
    const rowOf = (kind: string) => before.find((one: { kind: string }) => one.kind === kind).row;
    const long = wav(200);
    chat(() => long);
    await put(rowOf('music'));
    const other = long.slice();
    other[800_000] = 50;
    chat(() => other);
    await put(rowOf('effect'), 2);
    expect(new Set((await stored()).sounds!.map(({ file }) => file)).size).toBe(2);
  });

  it('leave the name of their row alone when they come without one', async () => {
    const effect = async () => (await told())[0].rows.find(({ kind }: { kind: string }) => kind === 'effect');
    await put((await effect()).row, 1, { file_name: undefined });
    expect(await effect()).toMatchObject({ text: 'Door', sound: 'Sound from the chat.wav' });
    chat(() => wav(2, 1));
    await put((await effect()).row, 2, { file_name: 'take2.wav' });
    expect(await effect()).toMatchObject({ text: 'Door', sound: 'take2.wav' });
  });

  it('are refused where they cannot go, before anything is fetched', async () => {
    const shots = await told();
    const pause = shots[0].rows.find((one: { kind: string }) => one.kind === 'pause').row;
    const goingOn = shots[1].rows.find((one: { kind: string }) => one.kind === 'music').row;
    expect((await put(pause)).text).toMatch('cannot have a sound');
    expect((await put(shots[0].shot)).text).toMatch('cannot have a sound');
    expect((await put(goingOn)).text).toMatch('goes on from the music before it');
    expect((await put('s9.9')).text).toMatch('no row "s9.9"');
    expect((await put(goingOn, 7)).text).toMatch('has been changed');
    expect((await put(goingOn, 1, { download_url: '/mnt/data/a.mp3' })).isError).toBe(true);
    expect((await call('put_sound', { cinematic: id, revision: 1, row: goingOn })).text).toMatch('The sound did not arrive');
    expect(asked).toBe(0);
  });

  it('are refused when they are no sounds, damaged, too large, or do not fit', async () => {
    const line = (await told())[0].rows.find(({ kind }: { kind: string }) => kind === 'line').row;
    chat(() => new TextEncoder().encode('<script>alert(1)</script>'));
    expect((await put(line)).text).toMatch('not a sound');
    chat(() => wav(1).slice(0, 30));
    expect((await put(line)).text).toMatch('may be damaged');
    chat(() => new Uint8Array(MAX_SOUND + 1));
    expect((await put(line)).text).toMatch('The sound is too large: at most 30 MB');
    chat(() => wav(9));
    room = 1000;
    expect((await put(line)).text).toMatch('room for pictures and sound is full');
    expect(await rows(db, 'SELECT id FROM files')).toEqual([]);
    expect((await read(db, id))!.rev).toBe(1);
  });
});
