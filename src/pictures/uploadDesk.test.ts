import { beforeEach, expect, it, vi } from 'vitest';

import { type Cinematic, newCinematic } from '../data/cinematic';
import { addShot } from '../editor/shots';
import { add, setText } from '../script/edit';
import { goalAt, targetAt } from '../sounds/sounds';
import type { Item } from '../saving/studio';
import { bringIn } from './pictures';
import { Refused } from './upload';
import { UploadDesk } from './uploadDesk';

const HEAD = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array<number>(20).fill(0)]);
/** What is inside is its name, unless it is told. */
const file = (name: string, inside = name) => new File([HEAD, inside.padEnd(20)], name);

let data: Cinematic;
let shot: string;
/** Lets the uploads that are waiting go on, by the order they were sent in. */
let sent: { done: () => void; fail: (error: Error) => void }[];
/** What is stored, by its name there. */
let stored: Map<string, Blob>;
let others: Item[];
let offline: boolean;
let broken: boolean;
let desk: UploadDesk;
beforeEach(() => {
  const made = addShot(newCinematic('Boats', ''), undefined)!;
  data = made.cinematic;
  shot = made.shot;
  sent = [];
  stored = new Map();
  others = [];
  offline = false;
  broken = false;
  desk = new UploadDesk(
    {
      getSnapshot: () => ({ items: [{ id: 'a', data } as Item, ...others], loaded: true, now: 0, safe: true }),
      change: (_, seen, next) => {
        if (seen !== data) return false;
        data = next;
        return true;
      },
    },
    {
      measure: () => Promise.resolve({ width: 10, height: 10 }),
      listen: () => (broken ? Promise.reject(new Error('Damaged')) : Promise.resolve({ duration: 6, peaks: '0az' })),
      send: (id, content) =>
        new Promise((done, fail) => {
          stored.set(id, content);
          sent.push({ done, fail });
        }),
      read: (id) => (offline ? Promise.reject(new Error('No connection')) : Promise.resolve(stored.get(id)!)),
    },
  );
});

const waiting = (count: number) => vi.waitFor(() => expect(sent).toHaveLength(count));
const settled = (count: number) => vi.waitFor(() => expect(desk.of('a').uploads).toHaveLength(count));
const shown = () => data.pictures?.find(({ id }) => id === data.shots.find(({ key }) => key === shot)?.picture)?.name;

it('goes on when nobody looks, and lands in the cinematic as it is by then', async () => {
  const leave = desk.open('a', { data, land: () => false, change: () => false });
  await desk.upload('a', [file('boat.jpg')], { shot });
  leave();
  data = { ...data, name: 'Ships' };
  await waiting(1);
  expect(desk.busy).toBe(true);
  sent[0]!.done();
  await settled(0);
  expect([data.name, shown(), desk.busy]).toEqual(['Ships', 'boat.jpg', false]);
});

it('goes through what is on screen, and tries again when that was changed first', async () => {
  let refusals = 1;
  const land = vi.fn((picture, goal) => {
    if (refusals-- > 0) return false;
    data = bringIn(data, picture, goal);
    return true;
  });
  desk.open('a', { data, land, change: () => false });
  await desk.upload('a', [file('boat.jpg')], { shot });
  await waiting(1);
  sent[0]!.done();
  await settled(0);
  expect(land).toHaveBeenCalledTimes(2);
  expect(shown()).toBe('boat.jpg');
});

it('keeps one that failed until it is tried again', async () => {
  await desk.upload('a', [file('boat.jpg')], { shot });
  await waiting(1);
  sent[0]!.fail(new Error('No connection'));
  await vi.waitFor(() => expect(desk.of('a').uploads[0]?.failed).toBe(true));
  desk.retry('a', desk.of('a').uploads[0]!.id);
  await waiting(2);
  sent[1]!.done();
  await settled(0);
  expect(shown()).toBe('boat.jpg');
});

it('gives a shot what was asked for last, whichever arrives first', async () => {
  await desk.upload('a', [file('first.jpg')], { shot });
  await desk.upload('a', [file('second.jpg')], { shot });
  await waiting(2);
  sent[1]!.done();
  await settled(1);
  sent[0]!.done();
  await settled(0);
  expect(shown()).toBe('second.jpg');
  expect(data.pictures).toHaveLength(2);
});

it('replaces a picture with what was asked for last', async () => {
  await desk.upload('a', [file('old.jpg')], { shot });
  await waiting(1);
  sent[0]!.done();
  await settled(0);
  const replaces = data.pictures![0]!.id;
  await desk.upload('a', [file('first.jpg')], { replaces });
  await desk.upload('a', [file('second.jpg')], { replaces });
  await waiting(3);
  sent[2]!.done();
  await settled(1);
  sent[1]!.done();
  await settled(0);
  expect(shown()).toBe('second.jpg');
});

it('does not go into a shot that was added later with the key of the one it was for', async () => {
  await desk.upload('a', [file('boat.jpg')], { shot });
  const before = data;
  desk.open('a', { data: { ...data, shots: [] }, land: () => false, change: () => false })();
  data = before;
  await waiting(1);
  sent[0]!.done();
  await settled(0);
  expect(shown()).toBeUndefined();
  expect(data.pictures).toHaveLength(1);
});

it('takes the place of one that landed just as it was chosen', async () => {
  await desk.upload('a', [file('first.jpg')], { shot });
  await waiting(1);
  const slow = file('second.jpg');
  const slice = slow.slice.bind(slow);
  slow.slice = (...part) => {
    const head = slice(...part);
    head.arrayBuffer = async () => {
      sent[0]!.done();
      await settled(0);
      return slice(...part).arrayBuffer();
    };
    return head;
  };
  await desk.upload('a', [slow], { shot });
  await waiting(2);
  sent[1]!.done();
  await settled(0);
  expect(shown()).toBe('second.jpg');
});

it('names what was not taken until it is read, and takes the rest', async () => {
  await desk.upload('a', [new File(['words'], 'notes.txt'), file('boat.jpg'), file('full.jpg')]);
  await waiting(2);
  sent[0]!.done();
  sent[1]!.fail(new Refused('did not fit.'));
  await settled(0);
  await desk.upload('a', []);
  expect(desk.of('a').refused.map(({ name }) => name)).toEqual(['notes.txt', 'full.jpg']);
  expect(data.pictures?.map(({ name }) => name)).toEqual(['boat.jpg']);
  desk.dismiss('a');
  expect(desk.of('a').refused).toEqual([]);
});

it('does not store the same picture twice, whatever it is called', async () => {
  await desk.upload('a', [file('boat.jpg')]);
  await waiting(1);
  sent[0]!.done();
  await settled(0);
  await desk.upload('a', [file('copy.jpg', 'boat.jpg')]);
  await settled(0);
  await vi.waitFor(() => expect(desk.of('a').refused).toEqual([{ name: 'copy.jpg', why: 'is already in Pictures.' }]));
  // Meant for a shot, the one that is there goes into it.
  await desk.upload('a', [file('copy.jpg', 'boat.jpg')], { shot });
  await settled(0);
  await vi.waitFor(() => expect(shown()).toBe('boat.jpg'));
  expect(data.pictures).toHaveLength(1);
  expect(sent).toHaveLength(1);
});

it('uses the stored file of another cinematic', async () => {
  const boat = { ...file('boat.jpg'), id: 'x', file: 'stored', small: 'less', name: 'boat.jpg', size: 44, width: 9, height: 5, addedAt: 1 };
  others = [{ id: 'b', data: { ...newCinematic('Ships', ''), pictures: [boat] } } as unknown as Item];
  stored.set('stored', file('boat.jpg'));
  await desk.upload('a', [file('mine.jpg', 'boat.jpg')]);
  await settled(0);
  await vi.waitFor(() => expect(data.pictures).toHaveLength(1));
  expect(data.pictures![0]).toMatchObject({ file: 'stored', small: 'less', width: 9, name: 'mine.jpg' });
  expect(data.pictures![0]!.id).not.toBe('x');
  expect(sent).toHaveLength(0);
});

it('takes the same file once when it is chosen twice, and another one of the same size', async () => {
  await desk.upload('a', [file('boat.jpg'), file('copy.jpg', 'boat.jpg'), file('ship.jpg')]);
  await waiting(2);
  expect(desk.of('a').refused).toEqual([{ name: 'copy.jpg', why: 'is on its way already.' }]);
  sent.forEach(({ done }) => done());
  await settled(0);
  await desk.upload('a', [file('mast.jpg')]);
  await waiting(3);
});

const failed = () => vi.waitFor(() => expect(desk.of('a').uploads[0]?.failed).toBe(true));

it('tries one that failed again when the same file is chosen', async () => {
  await desk.upload('a', [file('boat.jpg')]);
  await waiting(1);
  sent[0]!.fail(new Error('No connection'));
  await failed();
  await desk.upload('a', [file('boat.jpg')]);
  await waiting(2);
  sent[1]!.done();
  await settled(0);
  expect(data.pictures).toHaveLength(1);
  expect(desk.of('a').refused).toEqual([]);
});

it('looks for the same file again when it could not be read the first time', async () => {
  await desk.upload('a', [file('boat.jpg')]);
  await waiting(1);
  sent[0]!.done();
  await settled(0);
  offline = true;
  await desk.upload('a', [file('copy.jpg', 'boat.jpg')], { shot });
  await waiting(2);
  sent[1]!.fail(new Error('No connection'));
  await failed();
  offline = false;
  broken = false;
  desk.retry('a', desk.of('a').uploads[0]!.id);
  await settled(0);
  expect(shown()).toBe('boat.jpg');
  expect(data.pictures).toHaveLength(1);
  expect(sent).toHaveLength(2);
});

it('waits for the same file that is on its way, and sends it itself when that one fails', async () => {
  await desk.upload('a', [file('boat.jpg')]);
  await desk.upload('a', [file('copy.jpg', 'boat.jpg')], { shot });
  await waiting(1);
  sent[0]!.done();
  await settled(0);
  expect(shown()).toBe('boat.jpg');
  expect(data.pictures).toHaveLength(1);
  expect(sent).toHaveLength(1);

  await desk.upload('a', [file('ship.jpg')]);
  await desk.upload('a', [file('other.jpg', 'ship.jpg')], { shot });
  await waiting(2);
  sent[1]!.fail(new Error('No connection'));
  await waiting(3);
  sent[2]!.done();
  await settled(1);
  expect(shown()).toBe('other.jpg');
});

it('says so when the shot has this picture already', async () => {
  await desk.upload('a', [file('boat.jpg')], { shot });
  await waiting(1);
  sent[0]!.done();
  await settled(0);
  await desk.upload('a', [file('boat.jpg')], { shot });
  await settled(0);
  await vi.waitFor(() => expect(desk.of('a').refused).toHaveLength(1));
  expect(shown()).toBe('boat.jpg');
});

it('only adds a file that is chosen again, also when it first failed as a replacement', async () => {
  await desk.upload('a', [file('old.jpg')], { shot });
  await waiting(1);
  sent[0]!.done();
  await settled(0);
  await desk.upload('a', [file('new.jpg')], { replaces: data.pictures![0]!.id });
  await waiting(2);
  sent[1]!.fail(new Error('No connection'));
  await failed();
  await desk.upload('a', [file('new.jpg')]);
  await waiting(3);
  sent[2]!.done();
  await settled(0);
  expect(data.pictures!.map(({ name }) => name)).toEqual(['old.jpg', 'new.jpg']);
  expect(shown()).toBe('old.jpg');
});

it('does not send one that failed when the same file has landed meanwhile', async () => {
  await desk.upload('a', [file('boat.jpg')]);
  await waiting(1);
  sent[0]!.fail(new Error('No connection'));
  await failed();
  await desk.upload('a', [file('boat.jpg')], { shot });
  await waiting(2);
  sent[1]!.done();
  await settled(1);
  desk.retry('a', desk.of('a').uploads[0]!.id);
  await settled(0);
  expect(data.pictures).toHaveLength(1);
  expect(sent).toHaveLength(2);
});

/** One picture that is there, and a file of the same name that waits for an answer. */
const clashing = async (inside = 'newer') => {
  await desk.upload('a', [file('boat.jpg')], { shot });
  await waiting(1);
  sent[0]!.done();
  await settled(0);
  await desk.upload('a', [file('sea.jpg'), file('Boat.jpg', inside)]);
  return desk.of('a').clashes[0]!;
};
const names = () => data.pictures?.map(({ name }) => name);

it('asks about a name that is there, while the others go on', async () => {
  const { name, old, same } = await clashing();
  expect([name, old.name, same, desk.busy]).toEqual(['Boat.jpg', 'boat.jpg', false, true]);
  expect(desk.of('a').uploads.map((one) => one.name)).toEqual(['sea.jpg']);
  await waiting(2);
  sent[1]!.done();
  await settled(0);
});

it('replaces, so that the shot shows the new one', async () => {
  const { id, name } = await clashing();
  desk.answer('a', [{ id, name, choice: 'replace' }]);
  await waiting(3);
  sent[1]!.done();
  sent[2]!.done();
  await settled(0);
  expect([shown(), names()?.length, desk.of('a').clashes]).toEqual(['Boat.jpg', 2, []]);
});

it('skips, and forgets the file', async () => {
  const { id, name } = await clashing();
  desk.answer('a', [{ id, name, choice: 'skip' }]);
  await waiting(2);
  sent[1]!.done();
  await settled(0);
  expect([names(), desk.busy]).toEqual([['boat.jpg', 'sea.jpg'], false]);
});

it('keeps both under another name, also of the same picture, which is stored once', async () => {
  const { id, same } = await clashing('boat.jpg');
  expect(same).toBe(true);
  desk.answer('a', [{ id, name: 'Boat (2).jpg', choice: 'rename' }]);
  await waiting(2);
  sent[1]!.done();
  await settled(0);
  expect(names()?.sort()).toEqual(['Boat (2).jpg', 'boat.jpg', 'sea.jpg']);
  expect(new Set(data.pictures?.map((one) => one.file)).size).toBe(2);
  expect(sent).toHaveLength(2);
});

it('leaves everything as it is when the same picture would replace itself', async () => {
  const { id, name } = await clashing('boat.jpg');
  desk.answer('a', [{ id, name, choice: 'replace' }]);
  // It is there, as asked for, so it is not told that it was skipped.
  expect(desk.of('a').round).toMatchObject({ saved: ['boat.jpg'], skipped: 0 });
  expect(desk.of('a').uploads.map((one) => one.name)).toEqual(['sea.jpg']);
  expect(desk.of('a').refused).toEqual([]);
  await waiting(2);
  sent[1]!.done();
  await settled(0);
});

it('asks about all files of one drop at once', async () => {
  const { id, name } = await clashing();
  desk.answer('a', [{ id, name, choice: 'skip' }]);
  await waiting(2);
  sent[1]!.done();
  await settled(0);
  const seen: number[] = [];
  const stop = desk.subscribe(() => seen.push(desk.of('a').clashes.length));
  await desk.upload('a', [file('boat.jpg', 'x'), file('sea.jpg', 'y')]);
  stop();
  // Never only one of them.
  expect([...new Set(seen)]).toEqual([0, 2]);
});

it('asks again when one that should have replaced a picture failed', async () => {
  const { id, name } = await clashing();
  desk.answer('a', [{ id, name, choice: 'replace' }]);
  await waiting(3);
  sent[1]!.done();
  sent[2]!.fail(new Error('No connection'));
  await vi.waitFor(() => expect(desk.of('a').uploads.map(({ failed }) => failed)).toEqual([true]));
  await desk.upload('a', [file('Boat.jpg', 'newer')]);
  expect([desk.of('a').uploads.length, desk.of('a').clashes.length]).toEqual([0, 1]);
  // Dropped once more while it is asked about.
  await desk.upload('a', [file('Boat.jpg', 'newer')]);
  expect(desk.of('a').clashes).toHaveLength(1);
});

it('gives two different files of one name two names', async () => {
  await desk.upload('a', [file('boat.jpg', 'one'), file('boat.jpg', 'two')]);
  await waiting(2);
  sent.forEach(({ done }) => done());
  await settled(0);
  expect(names()?.sort()).toEqual(['boat (2).jpg', 'boat.jpg']);
  await desk.upload('a', [file('boat.jpg', 'three'), file('boat.jpg', 'four')]);
  desk.answer('a', desk.of('a').clashes.map(({ id, name }) => ({ id, name, choice: 'replace' })));
  await waiting(4);
  sent.forEach(({ done }) => done());
  await settled(0);
  expect(names()?.sort()).toEqual(['boat (2).jpg', 'boat (3).jpg', 'boat.jpg']);
});

it.each([0, 1])('keeps the same picture when another file replaces it at once, the same one being number %i', async (at) => {
  await desk.upload('a', [file('boat.jpg')]);
  await waiting(1);
  sent[0]!.done();
  await settled(0);
  const files = [file('boat.jpg', 'newer')];
  files.splice(at, 0, file('boat.jpg'));
  const before = data.pictures![0]!.file;
  await desk.upload('a', files);
  desk.answer('a', desk.of('a').clashes.map(({ id, name }) => ({ id, name, choice: 'replace' })));
  await waiting(2);
  sent[1]!.done();
  await settled(0);
  expect(names()?.sort()).toEqual(['boat (2).jpg', 'boat.jpg']);
  expect(data.pictures?.map((one) => one.file)).toContain(before);
  expect(desk.of('a').round).toMatchObject({ skipped: 0, refused: 0 });
  expect(desk.of('a').round.saved).toHaveLength(2);
});

it('replaces with the same file when the picture became another one meanwhile', async () => {
  const { id, name, old } = await clashing('boat.jpg');
  data = { ...data, pictures: data.pictures?.map((one) => (one.id === old.id ? { ...one, file: 'other' } : one)) };
  desk.answer('a', [{ id, name, choice: 'replace' }]);
  expect(desk.of('a').uploads.map((one) => one.name)).toEqual(['Boat.jpg', 'sea.jpg']);
  await waiting(3);
  sent.forEach(({ done }) => done());
  await settled(0);
});

it('counts what one drop brought, and begins anew with the next', async () => {
  const { id, name } = await clashing();
  expect(desk.of('a')).toMatchObject({ checking: 0, round: { saved: [], skipped: 0 } });
  desk.answer('a', [{ id, name, choice: 'skip' }]);
  await waiting(2);
  sent[1]!.fail(new Error('No connection'));
  await vi.waitFor(() => expect(desk.of('a').uploads[0]?.failed).toBe(true));
  expect(desk.of('a').round).toMatchObject({ ids: [desk.of('a').uploads[0]!.id], saved: [], skipped: 1 });
  // Tried again on its own, which is a new beginning.
  desk.retry('a', desk.of('a').uploads[0]!.id);
  await waiting(3);
  sent[2]!.done();
  await settled(0);
  expect(desk.of('a').round).toMatchObject({ saved: ['sea.jpg'], skipped: 0 });
  // Only refused files leave nothing to tell.
  await desk.upload('a', [new File(['words'], 'notes.txt')]);
  expect(desk.of('a')).toMatchObject({ checking: 0, round: { ids: [], saved: [], skipped: 0 } });
});

it('counts a refused file, and tells nothing more once the last failed one is dismissed', async () => {
  await desk.upload('a', [new File(['words'], 'notes.txt'), file('boat.jpg'), file('sea.jpg')]);
  await waiting(2);
  sent[0]!.done();
  sent[1]!.fail(new Error('No connection'));
  await vi.waitFor(() => expect(desk.of('a').uploads.map(({ failed }) => failed)).toEqual([true]));
  expect(desk.of('a').round).toMatchObject({ saved: ['boat.jpg'], refused: 1 });
  desk.discard('a', desk.of('a').uploads[0]!.id);
  expect(desk.of('a').round).toMatchObject({ ids: [], saved: [] });
});

const mp3 = (name: string, inside = name) => new File(['ID3', inside.padEnd(20)], name);
/** Writes lines under the only shot, with these words. */
const say = (...words: string[]) => {
  for (const [index, text] of words.entries()) {
    data = add(data, 1 + index, 'line')!.cinematic;
    data = setText(data, 2 + index, text)!.cinematic;
  }
};
const voices = () => data.lines.map(({ voice }) => data.sounds?.find(({ id }) => id === voice?.sound)?.name);

it('puts a voice on its line, also when another line was written before it meanwhile', async () => {
  say('Hello', 'Good evening');
  const on = targetAt(data, 'line', 1)!;
  await desk.upload('a', [mp3('evening.mp3')], { sound: { on } });
  await waiting(1);
  data = setText(add(data, 1, 'line')!.cinematic, 2, 'First')!.cinematic;
  sent[0]!.done();
  await settled(0);
  expect(voices()).toEqual([undefined, undefined, 'evening.mp3']);
  expect(data.lines[2]?.duration).toBe(6);
});

it('keeps only the sound that was asked for last, whichever arrives first', async () => {
  say('Hello');
  for (const name of ['first.mp3', 'second.mp3']) {
    await desk.upload('a', [mp3(name)], { sound: { on: targetAt(data, 'line', 0)! } });
  }
  await waiting(2);
  sent[1]!.done();
  await settled(0);
  sent[0]!.done();
  await new Promise((done) => setTimeout(done, 20));
  expect(voices()).toEqual(['second.mp3']);
  expect(desk.of('a').refused).toEqual([]);
});

it('says so when the line of a voice is gone', async () => {
  say('Hello', 'Good evening');
  await desk.upload('a', [mp3('evening.mp3')], { sound: { on: targetAt(data, 'line', 1)! } });
  await waiting(1);
  data = { ...data, lines: data.lines.slice(0, 1) };
  sent[0]!.done();
  await settled(0);
  expect(voices()).toEqual([undefined]);
  expect(desk.of('a').refused[0]?.why).toContain('was not added');
});

it('changes nothing for a file that is no sound, or cannot be opened', async () => {
  say('Hello');
  const before = data;
  const sound = { on: targetAt(data, 'line', 0)! };
  await desk.upload('a', [file('boat.jpg')], { sound });
  broken = true;
  await desk.upload('a', [mp3('broken.mp3')], { sound });
  await settled(0);
  const [other, damaged] = desk.of('a').refused;
  expect(other?.why).toContain('Use MP3, WAV, M4A or OGG');
  expect(damaged?.why).toContain('cannot be opened');
  expect([data, sent.length]).toEqual([before, 0]);
});

it('stores the same sound once, and lets it be used twice', async () => {
  data = { ...data, duration: 4 };
  await desk.upload('a', [mp3('knock.mp3')], { sound: goalAt(data, 'effect', 0)! });
  await waiting(1);
  sent[0]!.done();
  await settled(0);
  await desk.upload('a', [mp3('knock.mp3')], { sound: goalAt(data, 'effect', 1)! });
  await settled(0);
  await vi.waitFor(() => expect(data.effects).toHaveLength(2));
  expect(sent).toHaveLength(1);
  expect(data.sounds).toHaveLength(1);
});
