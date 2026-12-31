import { describe, expect, it } from 'vitest';

import { rowBeingRead, sectionOnScreen } from './place';

describe('the row being read', () => {
  const view = { top: 100, bottom: 600 };

  it('is the first that begins on screen', () => {
    expect(rowBeingRead([20, 130, 200], view)).toBe(1);
  });

  it('counts a heading that rounding left a part of a pixel above the top', () => {
    expect(rowBeingRead([20, 99.44, 200], view)).toBe(1);
  });

  it('is the long one that fills the screen, not the next one below it', () => {
    expect(rowBeingRead([20, 50, 700], view)).toBe(1);
  });

  it('is none in an empty script', () => {
    expect(rowBeingRead([], view)).toBe(-1);
  });
});

describe('the section on screen', () => {
  const at = (scrollTop: number) =>
    sectionOnScreen([0, 500, 1000], { scrollTop, clientHeight: 400, scrollHeight: 1100 });

  it('changes when a heading comes near the top', () => {
    expect([0, 439, 440, 600].map(at)).toEqual([0, 0, 1, 1]);
  });

  it('is the last one at the very end', () => {
    expect(at(700)).toBe(2);
  });
});
