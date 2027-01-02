import { expect, it } from 'vitest';

import { MAX_NAME } from '../data/check';
import { freeName, freeNames, named } from './names';

it('numbers a name before its ending, with the next number that is free', () => {
  expect(freeName('boat.jpg', ['boat.jpg'])).toBe('boat (2).jpg');
  expect(freeName('boat.jpg', ['boat.jpg', 'Boat (2).JPG'])).toBe('boat (3).jpg');
  expect(freeName('boat', ['boat'])).toBe('boat (2)');
});

it('keeps a very long name as long as it can be, with its number', () => {
  const name = freeName(`${'a'.repeat(MAX_NAME - 4)}.jpg`, []);
  expect(name).toHaveLength(MAX_NAME);
  expect(name.endsWith(' (2).jpg')).toBe(true);
});

it('gives no name twice', () => {
  expect(freeNames(['boat.jpg', 'BOAT.jpg'], ['boat.jpg'])).toEqual(['boat (2).jpg', 'BOAT (3).jpg']);
});

it('finds a name however its letters are written', () => {
  expect(named([{ name: 'Boat.JPG' }, { name: 'sea.jpg' }], 'boat.jpg')).toEqual([{ name: 'Boat.JPG' }]);
});
