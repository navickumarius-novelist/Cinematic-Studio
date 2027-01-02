import { expect, it } from 'vitest';

import { type Cinematic, newCinematic } from '../data/cinematic';
import { addChapter, addShot, renameChapter } from '../editor/shots';
import { see, sorted } from '../parts/list/look';
import { allPictures, pictureColumns, takeInto, usedPictures } from './columns';
import { bringIn, putInShot } from './pictures';

const NOW = new Date(2027, 0, 5).getTime();

/** Two chapters with a shot each, and three pictures: one in both, one in the second, one unused. */
function story(): Cinematic {
  const first = addShot(newCinematic('Boats', ''), undefined)!;
  const second = addChapter(first.cinematic, first.shot)!;
  const picture = (name: string, day: number, prompt?: string) => ({
    id: name,
    file: `file of ${name}`,
    name,
    size: 5000,
    width: 1,
    height: 1,
    addedAt: new Date(2026, 11, day).getTime(),
    prompt,
  });
  let now = renameChapter(second.cinematic, 1, 'The storm');
  now = bringIn(now, picture('both.jpg', 1), { shot: first.shot });
  now = bringIn(now, picture('spare.jpg', 2, 'A grey sea'), {});
  now = bringIn(now, picture('second.jpg', 3), { shot: second.shot });
  const third = addShot(now, second.shot)!;
  return putInShot(third.cinematic, third.shot, 'both.jpg');
}

it('knows where each picture is used', () => {
  expect(usedPictures(story()).map(({ shots, chapters }) => [shots, chapters])).toEqual([
    [['01A', '02B'], ['01', '02']],
    [[], []],
    [['02A'], ['02']],
  ]);
});

it('finds and orders pictures by everything the list shows', () => {
  const all = allPictures({ id: 'boats', data: story() }, []);
  const columns = pictureColumns(story(), all, NOW);
  const { rows } = all;
  const names = (found: typeof rows) => found.map(({ name }) => name);
  const search = (text: string) => names(see(rows, columns, { search: text, filters: {} }, '2027-01-05').rows);
  expect(search('the storm')).toEqual(['both.jpg', 'second.jpg']);
  expect(search('02a')).toEqual(['second.jpg']);
  expect(search('grey sea')).toEqual(['spare.jpg']);
  expect(search('not used')).toEqual(['spare.jpg']);
  expect(search('2 dec')).toEqual(['spare.jpg']);

  const seen = see(rows, columns, { search: '', filters: { shots: ['Not used'] } }, '2027-01-05');
  expect(names(seen.rows)).toEqual(['spare.jpg']);
  expect(seen.offered.get('shots')).toEqual(['01A', '02A', '02B', 'Not used']);
  expect(see(rows, columns, { search: '', filters: {} }, '').offered.get('chapter')).toEqual(['01', '02', 'Not used']);

  const by = (key: string, down = false) => names(sorted(rows, columns, [{ key, down }]));
  expect(by('added', true)).toEqual(['second.jpg', 'spare.jpg', 'both.jpg']);
  expect(by('chapter')).toEqual(['both.jpg', 'second.jpg', 'spare.jpg']);
  expect(by('prompt')[0]).toBe('spare.jpg');
});

it('shows a picture of another cinematic once, and takes it into this one', () => {
  const data = story();
  const [both, spare] = data.pictures!;
  const other = { ...newCinematic('Ships', ''), pictures: [{ ...both!, name: 'renamed.jpg' }, { ...spare!, file: 'else', prompt: 'A mast' }] };
  const all = allPictures({ id: 'boats', data }, [{ id: 'ships', data: other }, { id: 'copy', data: other }]);
  expect(all.rows.map(({ id, own, cinematics }) => [id, own, cinematics])).toEqual([
    ['both.jpg', true, ['boats', 'ships', 'copy']],
    ['spare.jpg', true, ['boats']],
    ['second.jpg', true, ['boats']],
    ['else', false, ['ships', 'copy']],
  ]);
  const columns = pictureColumns(data, all, NOW);
  const only = see(all.rows, columns, { search: '', filters: { cinematic: ['boats'] } }, '');
  expect(only.rows).toHaveLength(3);
  expect(see(all.rows, columns, { search: 'ships', filters: {} }, '').rows).toHaveLength(2);

  const shot = { ...data.shots[1]!, key: data.shots[1]!.key! };
  const taken = takeInto(data, shot as Parameters<typeof takeInto>[1], all.rows[3]!);
  expect(taken.pictures).toHaveLength(4);
  const added = taken.pictures!.at(-1)!;
  expect(added).toMatchObject({ file: 'else', prompt: 'A mast' });
  expect(added.id).not.toBe('else');
  expect(taken.shots[1]!.picture).toBe(added.id);
  expect(added).not.toHaveProperty('own');
});

it('filters by the size that is shown', () => {
  const data = story();
  const MB = 1024 * 1024;
  const sizes = [3.34 * MB, 3.36 * MB, 0.26 * MB];
  data.pictures = data.pictures!.map((one, index) => ({ ...one, size: Math.round(sizes[index]!) }));
  const all = allPictures({ id: 'boats', data }, []);
  const by = (from: string, to: string) =>
    see(all.rows, pictureColumns(data, all, NOW), { search: '', filters: { size: { rule: 'range', from, to } } }, '').rows;
  expect(by('3.3', '3.3')).toHaveLength(1);
  expect(by('', '0.26')).toHaveLength(1);
  expect(by('0.3', '')).toHaveLength(2);
});
