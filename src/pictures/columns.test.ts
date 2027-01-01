import { expect, it } from 'vitest';

import { type Cinematic, newCinematic } from '../data/cinematic';
import { addChapter, addShot, renameChapter } from '../editor/shots';
import { see, sorted } from '../parts/list/look';
import { pictureColumns, usedPictures } from './columns';
import { bringIn, putInShot } from './pictures';

const NOW = new Date(2027, 0, 5).getTime();

/** Two chapters with a shot each, and three pictures: one in both, one in the second, one unused. */
function story(): Cinematic {
  const first = addShot(newCinematic('Boats', ''), undefined)!;
  const second = addChapter(first.cinematic, first.shot)!;
  const picture = (name: string, day: number, prompt?: string) => ({
    id: name,
    file: '',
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
  const columns = pictureColumns(story(), NOW);
  const rows = usedPictures(story());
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
