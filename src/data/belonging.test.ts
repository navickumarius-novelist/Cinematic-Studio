import { expect, it } from 'vitest';

import { complete } from './belonging';
import { NO_PICTURE, newCinematic } from './cinematic';

it('gives a sound at the very border of two shots to the second', () => {
  // 4.2 + 4.9 is a little more than 9.1 for the computer.
  const cinematic = complete({
    ...newCinematic('Border', ''),
    duration: 13.1,
    shots: [
      { id: '01A', key: '1', start: 0, duration: 4.2, palette: NO_PICTURE },
      { id: '01B', key: '2', start: 4.2, duration: 4.9, palette: NO_PICTURE },
      { id: '01C', key: '3', start: 9.1, duration: 4, palette: NO_PICTURE },
    ],
    effects: [{ name: 'Knock', start: 9.1, duration: 1, shot: '2' }],
  });
  expect(cinematic.effects[0]?.shot).toBe('3');
});
