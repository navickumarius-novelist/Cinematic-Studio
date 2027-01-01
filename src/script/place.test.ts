import { describe, expect, it } from 'vitest';

import { sampleCinematic } from '../data/sample';
import {
  dropPlace,
  hasJumped,
  makeWay,
  rowAtTime,
  rowBeingRead,
  scrollToShow,
  sectionOnScreen,
} from './place';
import { listEntries, toScript, wordsOf } from './script';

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

describe('carrying a row', () => {
  const kinds = ['chapter', 'picture', 'line', 'line', 'picture', 'line'];
  /** 90 tall, with 10 between them. */
  const rows = kinds.map((kind, at) => ({ kind, at, top: at * 100, bottom: at * 100 + 90 }));
  const carry = (at: number, by: number, among = rows) =>
    dropPlace(among, at, { top: at * 100 + by, bottom: at * 100 + 90 + by });

  it('passes another row when its edge reaches the middle of that', () => {
    expect(carry(2, 0)).toBeUndefined();
    expect(carry(2, 54)).toBeUndefined();
    expect(carry(2, 55)).toBe(3);
    expect(carry(3, -55)).toBeUndefined();
    expect(carry(3, -56)).toBe(1);
    expect(carry(2, 9999)).toBe(5);
  });

  it('never lands between a heading and its picture', () => {
    expect(carry(5, -9999)).toBe(1);
  });

  it('lands below the heading while the pictures are not shown', () => {
    const lines = rows.filter(({ kind }) => kind !== 'picture');
    expect(carry(3, -9999, lines)).toBe(0);
    expect(carry(2, -9999, lines)).toBeUndefined();
  });

  it('takes the place of another picture with a picture', () => {
    expect(carry(1, 254)).toBeUndefined();
    expect(carry(1, 255)).toBe(4);
    expect(carry(4, -260)).toBe(1);
  });

  it('passes the rows next to it with a picture, but not with the first one of a chapter', () => {
    expect(carry(4, 54)).toBeUndefined();
    expect(carry(4, 55)).toBe(5);
    expect(carry(4, -55)).toBeUndefined();
    expect(carry(4, -56)).toBe(3);
    expect(carry(4, -200)).toBe(2);
    expect(carry(1, 200)).toBeUndefined();
    expect(makeWay(rows, 4, 5)).toEqual([0, 0, 0, 0, 100, -100]);
    // Two pictures stand closer together than a picture and a line.
    expect(makeWay(rows, 4, 2)).toEqual([0, 0, 90, 90, -210, -10]);
  });

  it('makes way by the space it takes', () => {
    expect(makeWay(rows, 2, undefined)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(makeWay(rows, 2, 4)).toEqual([0, 0, 200, -100, -100, 0]);
    expect(makeWay(rows, 5, 1)).toEqual([0, 0, 100, 100, 100, -300]);
  });

  it('makes way for a taller picture among the pictures only', () => {
    const uneven = rows.map((row, at) => (at === 4 ? { ...row, bottom: 520 } : at > 4 ? { ...row, top: 530, bottom: 620 } : row));
    expect(makeWay(uneven, 4, 1)).toEqual([0, 330, 30, 30, -300, 0]);
  });

  it('leaves no space between two sounds, and gives it back beside a line', () => {
    const tight = [
      { kind: 'chapter', at: 0, top: 0, bottom: 40 },
      { kind: 'picture', at: 1, top: 50, bottom: 90 },
      { kind: 'music', at: 2, top: 90, bottom: 130 },
      { kind: 'ambience', at: 3, top: 130, bottom: 170 },
      { kind: 'line', at: 4, top: 176, bottom: 216 },
    ];
    expect(makeWay(tight, 4, 2)).toEqual([0, 0, 0, 52, -40]);
  });
});

describe('the row that is played', () => {
  const entries = listEntries(toScript(sampleCinematic));
  const at = (time: number, cues = true) => {
    const place = rowAtTime(entries, time, cues);
    return place === undefined ? undefined : wordsOf(entries[place]!);
  };

  it('is the picture until its words begin, and never the music or a sound', () => {
    expect(at(0)).toMatch(/^An empty harbour/);
    expect(at(1)).toBe('The harbour had been quiet for years.');
    expect(at(12.5)).toMatch(/^Ona stands/);
  });

  it('is a line while the cues are hidden, and the heading before the first one of a chapter', () => {
    expect(at(0, false)).toBe('The harbour');
    expect(at(12.5, false)).toBe('Only one lamp was still lit every night.');
    for (const { start, title } of sampleCinematic.chapters) expect(at(start, false)).toBe(title);
  });
});

describe('going to another moment', () => {
  it('is told apart from the clock running', () => {
    expect(hasJumped(5, 5.02, true)).toBe(false);
    expect(hasJumped(5, 5, false)).toBe(false);
    expect(hasJumped(5, 5.02, false)).toBe(true);
    expect(hasJumped(5, 9, true)).toBe(true);
    expect(hasJumped(5, 4.9, true)).toBe(true);
  });
});
