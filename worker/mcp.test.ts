import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlatformProxy, type PlatformProxy } from 'wrangler';

import { type Cinematic, newCinematic } from '../src/data/cinematic';
import { sampleCinematic } from '../src/data/sample';
import type { Stored } from '../src/saving/messages';
import { handle } from './api';
import { type Database, read } from './database';
import worker from './index';
import { MAX_MESSAGE } from './mcp';

// The real database software, running on this computer and forgotten afterwards.
let platform: PlatformProxy<{ DB: Database }>;
let db: Database;
beforeAll(async () => {
  platform = await getPlatformProxy({ persist: false });
  db = platform.env.DB;
}, 60_000);
afterAll(() => platform.dispose());

const NOW = 1_000_000_000;
const ADDRESS = 'https://studio.test/api/mcp';
const post = (body: unknown, headers: Record<string, string> = {}, from = db) =>
  handle(
    new Request(ADDRESS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    from,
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
      expect((await handle(new Request(ADDRESS, { method }), db, NOW)).status).toBe(405);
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
