import { describe, expect, it } from 'vitest';

import { frameOf, scrollStep, touches } from './lasso';

describe('a frame drawn with the mouse', () => {
  const size = { width: 100, height: 200 };

  it('is the same from any corner, and stays on the list', () => {
    const frame = { left: 10, top: 20, right: 40, bottom: 60 };
    expect(frameOf({ x: 10, y: 20 }, { x: 40, y: 60 }, size)).toEqual(frame);
    expect(frameOf({ x: 40, y: 60 }, { x: 10, y: 20 }, size)).toEqual(frame);
    expect(frameOf({ x: 50, y: 50 }, { x: -30, y: 900 }, size)).toEqual({ left: 0, top: 50, right: 50, bottom: 200 });
  });

  it('takes what it touches, and not what only lies beside it', () => {
    const row = { left: 0, top: 50, right: 100, bottom: 100 };
    expect(touches({ left: 10, top: 90, right: 20, bottom: 120 }, row)).toBe(true);
    expect(touches({ left: 10, top: 100, right: 20, bottom: 120 }, row)).toBe(false);
  });

  it('scrolls only near an edge or past it', () => {
    expect(scrollStep(150, 0, 300)).toBe(0);
    expect(scrollStep(5, 0, 300)).toBeLessThan(0);
    expect(scrollStep(299, 0, 300)).toBeGreaterThan(0);
    expect(scrollStep(5000, 0, 300)).toBe(24);
  });
});
