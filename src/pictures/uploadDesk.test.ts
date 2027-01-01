import { beforeEach, expect, it, vi } from 'vitest';

import { type Cinematic, newCinematic } from '../data/cinematic';
import { addShot } from '../editor/shots';
import type { Item } from '../saving/studio';
import { bringIn } from './pictures';
import { Refused } from './upload';
import { UploadDesk } from './uploadDesk';

const file = (name: string) => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array<number>(20).fill(0)])], name);

let data: Cinematic;
let shot: string;
/** Lets the uploads that are waiting go on, by the order they were sent in. */
let sent: { done: () => void; fail: (error: Error) => void }[];
let desk: UploadDesk;
beforeEach(() => {
  const made = addShot(newCinematic('Boats', ''), undefined)!;
  data = made.cinematic;
  shot = made.shot;
  sent = [];
  desk = new UploadDesk(
    {
      getSnapshot: () => ({ items: [{ id: 'a', data } as Item], loaded: true, now: 0, safe: true }),
      change: (_, seen, next) => {
        if (seen !== data) return false;
        data = next;
        return true;
      },
    },
    {
      measure: () => Promise.resolve({ width: 10, height: 10 }),
      send: () => new Promise((done, fail) => sent.push({ done, fail })),
    },
  );
});

const waiting = (count: number) => vi.waitFor(() => expect(sent).toHaveLength(count));
const settled = (count: number) => vi.waitFor(() => expect(desk.of('a').uploads).toHaveLength(count));
const shown = () => data.pictures?.find(({ id }) => id === data.shots.find(({ key }) => key === shot)?.picture)?.name;

it('goes on when nobody looks, and lands in the cinematic as it is by then', async () => {
  const leave = desk.open('a', { data, land: () => false });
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
  desk.open('a', { data, land });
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
  desk.open('a', { data: { ...data, shots: [] }, land: () => false })();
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
