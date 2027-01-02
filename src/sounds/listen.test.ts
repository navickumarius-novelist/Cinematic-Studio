import { expect, it } from 'vitest';

import { MAX_PEAKS } from '../data/check';
import { barsOf, peaksOf } from './listen';

it('draws the real shape of a sound, next to its own loudest part', () => {
  // Silence, then half as loud as what comes last.
  const channel = Float32Array.from({ length: 900 }, (_, at) => (at < 300 ? 0 : at < 600 ? -0.2 : 0.4));
  const peaks = peaksOf([new Float32Array(900), channel], 3);
  expect(peaks).toHaveLength(120);
  expect([peaks[10], peaks[60], peaks[110]]).toEqual(['0', 'i', 'z']);
  expect(barsOf({ peaks, duration: 3 }, 3, 3)).toEqual([0, 18 / 35, 1]);
  // The clip is longer than the sound.
  expect(barsOf({ peaks, duration: 3 }, 6, 6).slice(3)).toEqual([0, 0, 0]);
  // Only the end of it is heard.
  expect(barsOf({ peaks, duration: 3 }, 2, 2, 1)).toEqual([18 / 35, 1]);
  // Zoomed in further than it was measured.
  expect(barsOf({ peaks: '0z', duration: 2 }, 2, 4)).toEqual([0, 0, 1, 1]);
});

it('keeps the shape of a very long sound small, and bears silence', () => {
  expect(peaksOf([new Float32Array(10_000)], 7200)).toBe('0'.repeat(MAX_PEAKS));
});
