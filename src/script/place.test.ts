import { describe, expect, it } from 'vitest';

import { dropPlace, rowBeingRead, scrollToShow, sectionOnScreen } from './place';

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

describe('where a carried row lands', () => {
  const kinds = ['chapter', 'picture', 'line', 'line', 'picture', 'line'];
  const rows = kinds.map((kind, at) => ({ kind, at, top: at * 100, bottom: at * 100 + 90 }));

  it('is below the row whose middle was passed', () => {
    expect(dropPlace(rows, 2, 340)).toBeUndefined();
    expect(dropPlace(rows, 2, 350)).toBe(3);
    expect(dropPlace(rows, 5, 210)).toBe(1);
    expect(dropPlace(rows, 2, 9999)).toBe(5);
  });

  it('is never between a heading and its picture', () => {
    expect(dropPlace(rows, 5, -50)).toBe(1);
  });

  it('is below the heading while the pictures are not shown', () => {
    const lines = rows.filter(({ kind }) => kind !== 'picture');
    expect(dropPlace(lines, 3, 0)).toBe(0);
    expect(dropPlace(lines, 2, 0)).toBeUndefined();
  });

  it('is the place of another picture for a picture', () => {
    expect(dropPlace(rows, 1, 450)).toBe(4);
    expect(dropPlace(rows, 4, 250)).toBe(1);
    expect(dropPlace(rows, 4, -50)).toBe(1);
    expect(dropPlace(rows, 4, 550)).toBeUndefined();
  });
});
