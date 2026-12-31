import { describe, expect, it } from 'vitest';

import { itemAt, lastStarted } from '../data/cinematic';
import { sampleCinematic } from '../data/sample';
import { openedIn } from './address';
import { rulerStep, zoomBy } from './scale';
import { formatChanged, formatClock, formatTimecode } from './time';

describe('time', () => {
  it('shows minutes, seconds and tenths', () => {
    expect(formatTimecode(0)).toBe('00:00.0');
    expect(formatTimecode(36.44)).toBe('00:36.4');
    expect(formatTimecode(311.3)).toBe('05:11.3');
  });

  it('never rounds up to 60 seconds', () => {
    expect(formatTimecode(59.96)).toBe('00:59.9');
  });

  it('shows whole seconds in the ruler', () => {
    expect(formatClock(95)).toBe('01:35');
  });
});

describe('when something changed', () => {
  const now = new Date(2027, 0, 1, 0, 10).getTime();
  const at = (...parts: [number, number, number, number, number]) =>
    formatChanged(new Date(...parts).getTime(), now);

  it('goes by calendar days, not by hours passed', () => {
    expect(at(2027, 0, 1, 0, 5)).toBe('Today, 00:05');
    expect(at(2026, 11, 31, 23, 55)).toBe('Yesterday');
  });

  it('names the year only when it is another one', () => {
    expect(formatChanged(new Date(2027, 2, 5).getTime(), new Date(2027, 5, 1).getTime())).toBe('5 Mar');
    expect(at(2026, 11, 20, 12, 0)).toBe('20 Dec 2026');
  });
});

describe('the address', () => {
  it('opens a cinematic, and the list for anything else', () => {
    expect(openedIn('#/cinematic/sample')).toBe('sample');
    for (const address of ['', '#/', '#/cinematic/', '#/cinematic/a/b']) {
      expect(openedIn(address)).toBeUndefined();
    }
  });
});

describe('what is playing', () => {
  const items = [
    { start: 0, duration: 2 },
    { start: 3, duration: 2 },
  ];

  it('covers the start of an item but not its end', () => {
    expect(itemAt(items, 0)).toBe(items[0]);
    expect(itemAt(items, 2)).toBeUndefined();
    expect(itemAt(items, 3)).toBe(items[1]);
  });

  it('keeps the last item at the very end', () => {
    expect(lastStarted(items, 5)).toBe(items[1]);
    expect(lastStarted([], 5)).toBeUndefined();
  });
});

describe('zoom', () => {
  it('zooms in when scrolling up and out when scrolling down', () => {
    expect(zoomBy(32, -100)).toBeGreaterThan(32);
    expect(zoomBy(32, 100)).toBeLessThan(32);
  });

  it('stops at both ends', () => {
    expect(zoomBy(32, -1e6)).toBe(160);
    expect(zoomBy(32, 1e6)).toBe(4);
  });

  it('matches the mockup at the normal zoom', () => {
    expect(rulerStep(32)).toEqual({ label: 5, tick: 1 });
  });

  it.each([4, 10, 20, 32, 60, 100, 160])('leaves room for the numbers at %i px/s', (scale) => {
    expect(rulerStep(scale).label * scale).toBeGreaterThanOrEqual(96);
  });
});

describe('sample cinematic', () => {
  const { chapters, shots, lines, music, ambience, effects, duration } = sampleCinematic;

  it.each([
    ['chapters', chapters],
    ['shots', shots],
  ])('%s follow each other without gaps to the end', (_, items) => {
    let end = 0;
    for (const item of items) {
      expect(item.start).toBe(end);
      end = item.start + item.duration;
    }
    expect(end).toBe(duration);
  });

  it.each([
    ['lines', lines],
    ['music', music],
    ['ambience', ambience],
    ['effects', effects],
  ])('%s do not overlap and stay inside the cinematic', (_, items) => {
    let end = 0;
    for (const item of items) {
      expect(item.start).toBeGreaterThanOrEqual(end);
      end = item.start + item.duration;
    }
    expect(end).toBeLessThanOrEqual(duration);
  });
});
