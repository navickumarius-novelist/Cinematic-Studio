import { expect, it } from 'vitest';

import type { SaveState } from '../saving/studio';
import { progressOf } from './progress';
import type { Arriving, Clash, Upload } from './uploadDesk';

const upload = (id: string, progress = 0, failed = false): Upload => ({
  ...{ id, name: `${id}.jpg`, preview: '', progress, failed },
});
const tell = (change: Partial<Arriving>, round: Partial<Arriving['round']> = {}, kept: SaveState = 'saved') =>
  progressOf({
    ...{ uploads: [], refused: [], clashes: [], checking: 0 },
    ...change,
    round: { ids: [], saved: [], skipped: 0, refused: 0, ...round },
  }, kept);

it('says nothing while nothing happens, or while it is asked', () => {
  expect(tell({})).toBeUndefined();
  expect(tell({ clashes: [{} as Clash] }, { ids: ['a'], saved: ['a.jpg'] })).toBeUndefined();
});

it('tells how far it is', () => {
  expect(tell({ checking: 1 })?.text).toBe('Checking files…');
  expect(tell({ uploads: [upload('a', 0.5)] }, { ids: ['a'] })).toEqual({
    ...{ text: 'Uploading a.jpg', part: 0.5, state: 'busy' },
  });
  const round = { ids: ['a', 'b', 'c', 'd'], saved: ['a.jpg', 'b.jpg'] };
  expect(tell({ uploads: [upload('c', 0.5), upload('d')] }, round)).toMatchObject({ text: 'Uploading 3 of 4', part: 0.625 });
});

it('tells how it ended', () => {
  expect(tell({}, { ids: ['a'], saved: ['a.jpg'] })?.text).toBe('a.jpg saved');
  expect(tell({}, { ids: ['a', 'b'], saved: ['a.jpg', 'b.jpg'] })).toEqual({ text: 'All 2 files saved', state: 'done' });
  expect(tell({}, { ids: ['a'], saved: ['a.jpg'], skipped: 2 })?.text).toBe('1 file saved, 2 skipped');
  expect(tell({}, { skipped: 1 })).toEqual({ text: '1 file skipped', state: 'done' });
  const failed = { uploads: [upload('b', 1, true)] };
  expect(tell(failed, { ids: ['a', 'b'], saved: ['a.jpg'] })).toEqual({ text: '1 file saved, 1 did not upload', state: 'failed' });
  expect(tell(failed, { ids: ['b'], skipped: 1 })).toEqual({ text: '1 file did not upload, 1 skipped', state: 'failed' });
  // One that failed earlier is no news.
  expect(tell(failed, {})).toBeUndefined();
});

it('does not say saved before the cinematic is, or "all" when some were not taken', () => {
  const round = { ids: ['a', 'b'], saved: ['a.jpg', 'b.jpg'] };
  expect(tell({}, round, 'saving')).toEqual({ text: 'Saving…', state: 'busy' });
  expect(tell({}, round, 'offline')).toEqual({ text: 'All 2 files uploaded, but not saved yet', state: 'failed' });
  expect(tell({}, { ...round, refused: 3 })?.text).toBe('2 files saved, 3 not taken');
  expect(tell({}, { refused: 3 })).toBeUndefined();
});
