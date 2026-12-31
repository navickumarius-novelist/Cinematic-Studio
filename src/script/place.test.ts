import { describe, expect, it } from 'vitest';

import { rowBeingRead, scrollToShow, sectionOnScreen } from './place';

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

describe('the row being edited', () => {
  const view = { top: 100, bottom: 400 };

  it('stays where it is when all of it can be seen', () => {
    expect(scrollToShow({ top: 150, bottom: 250 }, view, 0)).toBe(0);
  });

  it('comes out from under the bar, or from above the top', () => {
    expect(scrollToShow({ top: 350, bottom: 450 }, view, 0)).toBe(58);
    expect(scrollToShow({ top: 50, bottom: 150 }, view, 0)).toBe(-58);
  });

  it('shows the cursor when the row is taller than the screen', () => {
    const row = { top: 100, bottom: 2100 };
    expect(scrollToShow(row, view, 1)).toBe(1850);
    expect(scrollToShow(row, view, 0.1)).toBe(0);
  });
});
