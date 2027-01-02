import { describe, expect, it } from 'vitest';

import { addChapter, addShot, setLength } from '../editor/shots';
import { type Cinematic, newCinematic } from '../data/cinematic';
import { dragSound } from './arrange';
import { type FileKind, type SoundKind, bringInSound, goalAt, lengthOf, targetAt } from './sounds';
import { snap, snappingOf } from './snap';

function story(): Cinematic {
  const one = addShot(newCinematic('Lamp', ''), undefined)!;
  const two = addChapter(one.cinematic, one.shot)!;
  return setLength(setLength(two.cinematic, one.shot, 20)!.cinematic, two.shot, 10)!.cinematic;
}
const put = (cinematic: Cinematic, kind: FileKind, time: number, duration: number) => {
  const sound = { id: crypto.randomUUID(), file: crypto.randomUUID(), name: 'Bell.wav', size: 1, duration, peaks: '', addedAt: 1 };
  return bringInSound(cinematic, sound, goalAt(cinematic, kind, time)!)!;
};
const target = (cinematic: Cinematic, kind: SoundKind, at = 0) => targetAt(cinematic, kind, at)!;

/** An effect from 4 to 7.35, and music from 10 to 18. */
const some = put(put(story(), 'effect', 4, 3.35), 'music', 10, 8);
const bell = snappingOf(some, target(some, 'effect'));
const music = snappingOf(some, target(some, 'music'));

describe('snapping', () => {
  it('ends a sound exactly at the playhead, also between two tenths', () => {
    const drag = snap('end', 6.1, 6.2371, bell, 0.25);
    expect(drag).toEqual({ edge: 'end', time: 6.24, at: 6.24 });
    const { target: now, cinematic } = dragSound(some, target(some, 'effect'), drag)!;
    expect(now.item.start + lengthOf(cinematic, now)).toBeCloseTo(6.24);
  });

  it('puts sounds of any kind right behind each other, and lets go when dragged further', () => {
    expect(snap(undefined, 7.2, 0, music, 0.25)).toEqual({ time: 7.35, at: 7.35 });
    expect(dragSound(some, target(some, 'music'), { time: 7.35, at: 7.35 })?.target.item.start).toBe(7.35);
    expect(snap(undefined, 7, 0, music, 0.25)).toEqual({ time: 7 });
    expect(dragSound(some, target(some, 'music'), { time: 7.04 })?.target.item.start).toBe(7);
  });

  it('catches with the end of a whole sound too', () => {
    expect(snap(undefined, 6.5, 0, bell, 0.25)).toEqual({ time: 6.65, at: 10 });
  });

  it('takes the nearest, and the playhead when both are as near', () => {
    expect(snap('start', 9.9, 9.8, bell, 0.25).at).toBe(9.8);
    expect(snap('start', 9.99, 9.8, bell, 0.25).at).toBe(10);
  });

  it('does not catch on itself, but does on one that starts together with it', () => {
    expect(bell.edges).toEqual([10, 18]);
    const two = put(some, 'effect', 4, 2);
    expect(snappingOf(two, target(two, 'effect')).edges).toContain(4);
  });
});
