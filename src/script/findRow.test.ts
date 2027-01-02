import { expect, it } from 'vitest';

import { newCinematic } from '../data/cinematic';
import { addShot } from '../editor/shots';
import { add, addLineAt, remove, setText } from './edit';
import { findRow } from './useEditing';

const shot = addShot(newCinematic('Lamp', ''), undefined)!.cinematic;
const line = addLineAt(shot, 1)!;
const written = setText(line.cinematic, line.at!, 'Who is there?')!.cinematic;

it('keeps the open row open when a sound arrives above it', () => {
  const after = add(written, line.at! - 1, 'effect')!.cinematic;
  expect(findRow(written, line.at!, after)).toBe(line.at! + 1);
});

it('closes it when it is gone, or is no longer what it was', () => {
  expect(findRow(written, line.at!, remove(written, line.at!)!.cinematic)).toBeUndefined();
  expect(findRow(written, line.at!, setText(written, line.at!, 'Another')!.cinematic)).toBeUndefined();
});
