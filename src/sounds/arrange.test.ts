import { describe, expect, it } from 'vitest';

import { isCinematic } from '../data/check';
import { type Cinematic, type Sound, newCinematic, soundPieces } from '../data/cinematic';
import { addChapter, addShot, moveShot, overlapping, setLength } from '../editor/shots';
import { addLineAt, remove, setContinues, setText } from '../script/edit';
import { type Arranged, duplicateSound, moveSound, nudgeSound, splitSound, trimSound, wholeSound } from './arrange';
import { type FileKind, type SoundKind, bringInSound, clipsOf, cuesOf, entryOf, follow, goalAt, removeSound, targetAt } from './sounds';

const arrived = (duration: number, name = 'Storm theme.mp3'): Sound => ({
  id: crypto.randomUUID(),
  file: crypto.randomUUID(),
  name,
  size: 100,
  duration,
  peaks: '0az',
  addedAt: 1,
});

/** Two chapters, of 20 and 10 seconds. */
function story(): Cinematic {
  const one = addShot(newCinematic('Lamp', ''), undefined)!;
  const two = addChapter(one.cinematic, one.shot)!;
  return setLength(setLength(two.cinematic, one.shot, 20)!.cinematic, two.shot, 10)!.cinematic;
}
const put = (cinematic: Cinematic, kind: FileKind, time: number, duration: number, name?: string) =>
  bringInSound(cinematic, arrived(duration, name), goalAt(cinematic, kind, time)!)!;
const target = (cinematic: Cinematic, kind: SoundKind, at = 0) => targetAt(cinematic, kind, at)!;
/** A line with a voice of this length. */
function said(time: number, duration: number, cinematic = story()): Cinematic {
  const { cinematic: added } = addLineAt(cinematic, time)!;
  const at = added.lines.findIndex(({ voice }) => !voice);
  return bringInSound(added, arrived(duration), { on: target(added, 'line', at) })!;
}
const times = (cinematic: Cinematic, kind: FileKind) =>
  (kind === 'effect' ? cinematic.effects : soundPieces(cinematic[kind])).map(({ start, duration, from = 0 }) => [start, duration, from]);
const good = (result: Arranged | undefined): Arranged => {
  expect(result && isCinematic(result.cinematic)).toBe(true);
  expect(clipsOf(result!.cinematic, result!.target.kind)[result!.target.at]).toBe(result!.target.item);
  return result!;
};

describe('moving', () => {
  it('goes in steps of a tenth, and never before the start or past the last shot', () => {
    const some = put(story(), 'effect', 4, 3);
    const to = (time: number) => good(moveSound(some, target(some, 'effect'), time)).target.item.start;
    expect([to(5.26), to(-3), to(99)]).toEqual([5.3, 0, 29.5]);
    expect(moveSound(some, target(some, 'effect'), 4.04)).toBeUndefined();
  });

  it('gives a voice to the shot playing when it starts, and keeps it chosen among others', () => {
    const two = said(8, 2, said(1, 2));
    const moved = good(moveSound(two, target(two, 'line'), 22));
    expect(moved.target).toMatchObject({ at: 1, item: { start: 22, duration: 2 } });
    const [, second] = moved.cinematic.shots;
    expect(moved.cinematic.lines[1]?.shot).toBe(second?.key);
    const swapped = moveShot(moved.cinematic, second!.key!, { chapter: 0, at: 0 })!.cinematic;
    expect(swapped.lines.map(({ start }) => start)).toEqual([2, 18]);
  });

  it('forgets where a sound would have started, had its shot not become too short', () => {
    const some = put(story(), 'effect', 15, 3);
    const short = setLength(some, some.shots[0]!.key!, 10)!.cinematic;
    expect(short.effects[0]).toMatchObject({ start: 9.5, offset: 15 });
    const moved = good(moveSound(short, target(short, 'effect'), 3)).cinematic;
    expect(moved.effects[0]?.offset).toBeUndefined();
    expect(setLength(moved, moved.shots[0]!.key!, 20)!.cinematic.effects[0]?.start).toBe(3);
  });

  it('lets the last voice make the cinematic longer and shorter again', () => {
    const some = said(25, 4);
    const late = good(moveSound(some, target(some, 'line'), 28)).cinematic;
    expect([late.duration, late.chapters.at(-1)?.duration]).toEqual([32, 12]);
    expect(good(moveSound(late, target(late, 'line'), 20)).cinematic.duration).toBe(30);
  });

  it('marks voices that come to lie over each other', () => {
    const two = said(8, 2, said(1, 2));
    expect(overlapping(two.lines).size).toBe(0);
    expect(overlapping(good(moveSound(two, target(two, 'line'), 7)).cinematic.lines)).toEqual(new Set([0, 1]));
  });

  it('lets music play until the next one begins, also past another one', () => {
    const two = put(put(story(), 'music', 0, 8, 'One'), 'music', 12, 6, 'Two');
    const over = good(moveSound(two, target(two, 'music', 1), 5)).cinematic;
    expect(times(over, 'music')).toEqual([[0, 5, 0], [5, 6, 0]]);
    const past = good(moveSound(two, target(two, 'music', 0), 20));
    expect(past.target.at).toBe(1);
    expect(times(past.cinematic, 'music')).toEqual([[12, 6, 0], [20, 8, 0]]);
    // Two cannot begin together.
    expect(good(moveSound(two, target(two, 'music', 1), 0.2)).target.item.start).toBe(1);
  });

  it('keeps the places where music goes on, as long as it plays there', () => {
    const two = put(put(story(), 'music', 0, 30), 'music', 20, 10);
    const on = setContinues(two, entryOf(two, { kind: 'music', at: 1 }), true)!.cinematic;
    expect(times(on, 'music')).toEqual([[0, 30, 0]]);
    const later = good(moveSound(on, target(on, 'music'), 2)).cinematic;
    expect(later.music.map(({ start, continues }) => [start, continues])).toEqual([[2, undefined], [20, true]]);
    const cut = good(trimSound(on, target(on, 'music'), 'end', 15)).cinematic;
    expect(cut.music).toMatchObject([{ start: 0, duration: 15 }]);
    expect(cut.music).toHaveLength(1);
  });

  it('takes one small step with a key, to a whole tenth', () => {
    const some = put(story(), 'effect', 4, 3);
    const between = { ...some, effects: [{ ...some.effects[0]!, start: 4.25 }] };
    const step = (direction: -1 | 1, from = between) => nudgeSound(target(from, 'effect'), direction, { cinematic: from, target: target(from, 'effect') })?.target.item.start;
    expect([step(1), step(-1), step(1, some), step(-1, some)]).toEqual([4.3, 4.2, 4.1, 3.9]);
    const first = put(story(), 'effect', 0, 3);
    expect(step(-1, first)).toBeUndefined();
  });
});

describe('many small steps', () => {
  const walk = (cinematic: Cinematic, at: number, steps: (-1 | 1)[]) => {
    const before = { cinematic, target: target(cinematic, 'music', at) };
    return steps.reduce((now, direction) => nudgeSound(now.target, direction, before)!, before).cinematic;
  };
  const there = (count: number, first: -1 | 1) => [...Array<-1 | 1>(count).fill(first), ...Array<-1 | 1>(count).fill(first === 1 ? -1 : 1)];

  it('give back what was only passed over', () => {
    const two = put(put(story(), 'music', 0, 8, 'One'), 'music', 8, 6, 'Two');
    expect(times(walk(two, 1, Array<-1>(10).fill(-1)), 'music')).toEqual([[0, 7, 0], [7, 6, 0]]);
    expect(walk(two, 1, there(10, -1))).toEqual(two);
  });

  it('give back the places where music goes on', () => {
    const two = put(put(story(), 'music', 18, 12), 'music', 20, 10);
    const on = setContinues(two, entryOf(two, { kind: 'music', at: 1 }), true)!.cinematic;
    expect(walk(on, 0, Array<1>(12).fill(1)).music).toHaveLength(1);
    expect(walk(on, 0, there(12, 1))).toEqual(on);
  });
});

describe('a sound given its end on purpose', () => {
  it('keeps it when the script changes, and no hidden part is heard again', () => {
    const some = put(story(), 'music', 2, 40);
    const split = good(splitSound(some, target(some, 'music'), 12)).cinematic;
    const line = addLineAt(split, 5)!;
    const written = setText(line.cinematic, line.at!, 'A long story about the sea. '.repeat(18))!.cinematic;
    const [first, second] = soundPieces(written.music);
    expect(second!.start).toBeGreaterThan(20);
    expect([first?.start, first?.duration, second?.from]).toEqual([2, 10, 10]);
  });

  it('keeps it when its duplicate is removed', () => {
    const some = put(story(), 'music', 0, 60);
    const short = good(trimSound(some, target(some, 'music'), 'end', 5)).cinematic;
    const two = good(duplicateSound(short, target(short, 'music')));
    expect(times(removeSound(two.cinematic, two.target), 'music')).toEqual([[0, 5, 0]]);
  });
});

describe('music in front of one that is removed', () => {
  const script = (cinematic: Cinematic, at: number) => remove(cinematic, entryOf(cinematic, { kind: 'music', at }))!.cinematic;
  const timeline = (cinematic: Cinematic, at: number) => removeSound(cinematic, target(cinematic, 'music', at));
  /** Music trimmed to end at 8, or the first half of a split there, and another one caught right behind it. */
  const trimmed = (() => {
    const some = put(story(), 'music', 2, 60);
    return good(trimSound(some, target(some, 'music'), 'end', 8)).cinematic;
  })();
  const halved = (() => {
    const some = put(story(), 'music', 2, 60);
    const { cinematic, target: second } = good(splitSound(some, target(some, 'music'), 8));
    return timeline(cinematic, second.at);
  })();
  const caught = (before: Cinematic) => {
    const later = put(before, 'music', 12, 5, 'Two.mp3');
    return good(moveSound(later, target(later, 'music', 1), 8, true)).cinematic;
  };

  it.each([['timeline', timeline], ['script', script]])('stays as it was when that is done on the %s', (_, removed) => {
    for (const before of [trimmed, halved]) {
      const two = caught(before);
      expect(times(two, 'music')).toEqual([[2, 6, 0], [8, 5, 0]]);
      expect(times(removed(two, 1), 'music')).toEqual([[2, 6, 0]]);
      expect(times(removed(two, 0), 'music')).toEqual([[8, 5, 0]]);
    }
  });

  it('leaves those after it alone too, and can be made whole again', () => {
    const three = put(caught(trimmed), 'music', 15, 9, 'Three.mp3');
    const left = timeline(three, 1);
    expect(times(left, 'music')).toEqual([[2, 6, 0], [15, 9, 0]]);
    const whole = good(wholeSound(left, target(left, 'music'))).cinematic;
    expect(times(whole, 'music')).toEqual([[2, 13, 0], [15, 9, 0]]);
  });
});

describe('the same file twice', () => {
  const words = (count: number) => 'A long story about the sea. '.repeat(count);

  it('gives a split its whole first half back after the script was shorter for a while', () => {
    const line = addLineAt(put(story(), 'music', 0, 60), 5)!;
    const long = setText(line.cinematic, line.at!, words(18))!.cinematic;
    const cut = long.shots[1]!.start;
    const split = good(splitSound(long, target(long, 'music'), cut)).cinematic;
    const short = setText(split, line.at!, words(15))!.cinematic;
    expect(soundPieces(short.music)[0]!.duration).toBeLessThan(cut);
    const again = setText(short, line.at!, words(18))!.cinematic;
    expect(times(again, 'music').map(([start, , from]) => [start, from])).toEqual([[0, 0], [cut, cut]]);
    expect(again.music[0]?.duration).toBe(cut);
  });

  it('is no split when both play from the beginning', () => {
    const theme = arrived(60);
    const at = (cinematic: Cinematic, time: number) => bringInSound(cinematic, theme, goalAt(cinematic, 'music', time)!)!;
    const two = at(at(story(), 0), 20);
    const line = addLineAt(two, 5)!;
    const long = setText(line.cinematic, line.at!, words(18))!.cinematic;
    expect(long.shots[1]!.start).toBeGreaterThan(25);
    expect(long.music[0]?.duration).toBe(long.shots[1]!.start);
    const near = at(at(story(), 0), 12);
    expect(times(removeSound(near, target(near, 'music', 1)), 'music')).toEqual([[0, 12, 0]]);
  });
});

it('follows the right one of two that start together, also when all was read again', () => {
  const some = put(story(), 'effect', 2, 6, 'Bell.wav');
  const split = good(splitSound(some, target(some, 'effect'), 3)).cinematic;
  const moved = good(moveSound(split, target(split, 'effect', 1), 2));
  const read = JSON.parse(JSON.stringify(moved.cinematic)) as Cinematic;
  expect(follow(moved.target, read)?.item).toEqual(moved.target.item);
});

it('follows the one that was moved past its duplicate, and back', () => {
  const some = put(story(), 'effect', 2, 3, 'Bell.wav');
  const two = good(duplicateSound(some, target(some, 'effect'))).cinematic;
  const moved = good(moveSound(two, target(two, 'effect'), 12));
  expect(follow(target(two, 'effect'), moved.cinematic)?.item.start).toBe(12);
  expect(follow(moved.target, two)?.item.start).toBe(2);
});

describe('trimming', () => {
  it('hides the start, so that the rest is heard when it was before', () => {
    const some = said(5, 6);
    const cut = good(trimSound(some, target(some, 'line'), 'start', 7)).cinematic;
    expect(cut.lines[0]).toMatchObject({ start: 7, duration: 4, voice: { from: 2 } });
    expect(cuesOf(cut)).toMatchObject([{ start: 7, duration: 4, from: 2 }]);
    // And no further back than the file goes.
    const back = good(trimSound(cut, target(cut, 'line'), 'start', 1)).cinematic;
    expect(back).toEqual(some);
  });

  it('hides the end, and no more comes back than there is', () => {
    const some = put(story(), 'effect', 5, 6);
    const cut = good(trimSound(some, target(some, 'effect'), 'end', 7.52)).cinematic;
    expect(times(cut, 'effect')).toEqual([[5, 2.5, 0]]);
    expect(good(trimSound(cut, target(cut, 'effect'), 'end', 29)).cinematic).toEqual(some);
    expect(times(good(trimSound(some, target(some, 'effect'), 'end', 0)).cinematic, 'effect')).toEqual([[5, 0.3, 0]]);
  });

  it('stops at the music beside it', () => {
    const two = put(put(story(), 'music', 0, 10), 'music', 12, 9);
    const cut = good(trimSound(two, target(two, 'music', 1), 'start', 15)).cinematic;
    const tail = good(moveSound(cut, target(cut, 'music', 1), 10.5)).cinematic;
    expect(times(good(trimSound(tail, target(tail, 'music', 1), 'start', 2)).cinematic, 'music')[1]).toEqual([10, 6.5, 2.5]);
    const first = good(trimSound(two, target(two, 'music'), 'end', 4)).cinematic;
    const near = good(moveSound(first, target(first, 'music', 1), 6)).cinematic;
    expect(times(good(trimSound(near, target(near, 'music'), 'end', 9)).cinematic, 'music')[0]).toEqual([0, 6, 0]);
  });

  it('is not for what has no sound yet', () => {
    const silent = setText(addLineAt(story(), 1)!.cinematic, 2, 'Hello')!.cinematic;
    expect(trimSound(silent, target(silent, 'line'), 'end', 1.5)).toBeUndefined();
    expect(wholeSound(silent, target(silent, 'line'))).toBeUndefined();
  });

  it('can be taken back at once', () => {
    const some = said(5, 6);
    expect(wholeSound(some, target(some, 'line'))).toBeUndefined();
    const start = good(trimSound(some, target(some, 'line'), 'start', 7)).cinematic;
    const both = good(trimSound(start, target(start, 'line'), 'end', 9)).cinematic;
    expect(good(wholeSound(both, target(both, 'line'))).cinematic).toEqual(some);
  });

  it('comes back beside another one without changing what is heard when', () => {
    const some = put(put(story(), 'music', 2, 40), 'music', 22, 8, 'Other');
    const split = good(splitSound(some, target(some, 'music'), 12)).cinematic;
    const short = good(trimSound(split, target(split, 'music', 1), 'end', 14)).cinematic;
    expect(times(good(wholeSound(short, target(short, 'music', 1))).cinematic, 'music')[1]).toEqual([12, 10, 10]);
  });

  it('does not cut what plays on past the end when it is pulled outwards', () => {
    const some = put(story(), 'music', 0, 60);
    const long = { ...some, music: [{ ...some.music[0]!, duration: 60 }] };
    expect(trimSound(long, target(long, 'music'), 'end', 31)).toBeUndefined();
    expect(times(good(trimSound(long, target(long, 'music'), 'end', 29)).cinematic, 'music')).toEqual([[0, 29, 0]]);
  });

  it('is forgotten with another file', () => {
    const some = put(story(), 'effect', 5, 6);
    const cut = good(trimSound(some, target(some, 'effect'), 'start', 7)).cinematic;
    const other = bringInSound(cut, arrived(3, 'Bell.mp3'), { on: target(cut, 'effect') })!;
    expect(times(other, 'effect')).toEqual([[7, 3, 0]]);
  });
});

describe('splitting and duplicating', () => {
  it('cuts in two that sound as before, and goes on with the second', () => {
    const some = put(story(), 'music', 2, 12);
    const { cinematic, target: second } = good(splitSound(some, target(some, 'music'), 6.04));
    expect(second.at).toBe(1);
    expect(times(cinematic, 'music')).toEqual([[2, 4, 0], [6, 8, 4]]);
    expect(cinematic.sounds).toHaveLength(1);
    expect(cuesOf(cinematic)).toMatchObject([{ start: 2, duration: 4, from: 0 }, { start: 6, duration: 8, from: 4 }]);
    expect(wholeSound(cinematic, target(cinematic, 'music'))).toBeUndefined();
  });

  it('leaves silence when one of the two is removed', () => {
    const some = put(story(), 'music', 2, 12);
    const { cinematic, target: second } = good(splitSound(some, target(some, 'music'), 6));
    expect(times(removeSound(cinematic, second), 'music')).toEqual([[2, 4, 0]]);
    expect(times(removeSound(cinematic, target(cinematic, 'music')), 'music')).toEqual([[6, 8, 4]]);
  });

  it('needs enough on both sides, and leaves voices whole', () => {
    const some = put(story(), 'effect', 2, 3);
    expect([2.2, 4.8, 9].map((time) => splitSound(some, target(some, 'effect'), time))).toEqual([undefined, undefined, undefined]);
    const line = said(5, 6);
    expect(splitSound(line, target(line, 'line'), 7)).toBeUndefined();
    expect(duplicateSound(line, target(line, 'line'))).toBeUndefined();
  });

  it('puts the copy right behind, or where there is room', () => {
    const some = put(story(), 'effect', 2, 3);
    expect(times(good(duplicateSound(some, target(some, 'effect'))).cinematic, 'effect')).toEqual([[2, 3, 0], [5, 3, 0]]);
    const two = put(put(story(), 'music', 0, 5), 'music', 5, 6, 'Two');
    const copied = good(duplicateSound(two, target(two, 'music')));
    expect(copied.target).toMatchObject({ at: 2, item: { name: 'Storm theme', start: 11 } });
    expect(times(copied.cinematic, 'music')).toEqual([[0, 5, 0], [5, 6, 0], [11, 5, 0]]);
    const full = put(story(), 'music', 0, 60);
    expect(duplicateSound(full, target(full, 'music'))).toBeUndefined();
  });
});

it('opens what was saved before sounds could be trimmed, and refuses a broken place', () => {
  const some = put(story(), 'effect', 2, 3);
  expect(isCinematic(some)).toBe(true);
  expect(isCinematic({ ...some, effects: [{ ...some.effects[0]!, from: -1 }] })).toBe(false);
});
