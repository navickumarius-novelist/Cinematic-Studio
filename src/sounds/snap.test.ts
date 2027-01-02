import { describe, expect, it } from 'vitest';

import { addChapter, addShot, setLength } from '../editor/shots';
import { type Cinematic, newCinematic } from '../data/cinematic';
import { dragSound } from './arrange';
import { addLineAt } from '../script/edit';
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

/** An effect from 4 to 7.35, and music from 10 to 18. The shots are from 0 to 20 and from 20 to 30. */
const some = put(put(story(), 'effect', 4, 3.35), 'music', 10, 8);
const bell = (playhead = 0) => snappingOf(some, target(some, 'effect'), playhead);
const music = snappingOf(some, target(some, 'music'), 0);

describe('snapping', () => {
  it('ends a sound exactly at the playhead, also between two tenths', () => {
    const drag = snap('end', 6.1, bell(6.2371), 0.25);
    expect(drag).toEqual({ edge: 'end', time: 6.24, at: 6.24 });
    const { target: now, cinematic } = dragSound(some, target(some, 'effect'), drag)!;
    expect(now.item.start + lengthOf(cinematic, now)).toBeCloseTo(6.24);
  });

  it('puts sounds of any kind right behind each other, and lets go when dragged further', () => {
    expect(snap(undefined, 7.2, music, 0.25)).toEqual({ time: 7.35, at: 7.35 });
    expect(dragSound(some, target(some, 'music'), { time: 7.35, at: 7.35 })?.target.item.start).toBe(7.35);
    expect(snap(undefined, 7, music, 0.25)).toEqual({ time: 7 });
    expect(dragSound(some, target(some, 'music'), { time: 7.04 })?.target.item.start).toBe(7);
  });

  it('catches with the end of a whole sound too', () => {
    expect(snap(undefined, 6.5, bell(), 0.25)).toEqual({ time: 6.65, at: 10 });
  });

  it('starts and ends a sound exactly where a shot does, and lets go when dragged further', () => {
    expect(snap(undefined, 19.8, bell(), 0.25)).toEqual({ time: 20, at: 20 });
    expect(snap(undefined, 16.5, bell(), 0.25)).toEqual({ time: 16.65, at: 20 });
    expect(snap('end', 20.2, music, 0.25)).toEqual({ edge: 'end', time: 20, at: 20 });
    expect(snap(undefined, 19.7, bell(), 0.25)).toEqual({ time: 19.7 });
    expect(dragSound(some, target(some, 'effect'), { time: 20, at: 20 })?.target.item.start).toBe(20);
    const ended = dragSound(some, target(some, 'effect'), { time: 16.65, at: 20 })!;
    expect(ended.target.item.start + lengthOf(ended.cinematic, ended.target)).toBeCloseTo(20);
  });

  it('takes the nearest, and the playhead when both are as near', () => {
    expect(snap('start', 9.9, bell(9.8), 0.25).at).toBe(9.8);
    expect(snap('start', 9.99, bell(9.8), 0.25).at).toBe(10);
  });

  it('does not catch on itself, but does on one that starts together with it', () => {
    expect(bell().places).toEqual([0, 10, 18, 20, 30]);
    const two = put(some, 'effect', 4, 2);
    expect(snappingOf(two, target(two, 'effect'), 0).places).toContain(4);
  });

  it('does not catch on the end of the cinematic that comes along with the last voice', () => {
    const { cinematic: added } = addLineAt(story(), 28)!;
    const recording = { id: 'v', file: crypto.randomUUID(), name: 'Ona.wav', size: 1, duration: 5, peaks: '', addedAt: 1 };
    const long = bringInSound(added, recording, { on: target(added, 'line') })!;
    const end = long.duration;
    expect(end).toBeGreaterThan(30);
    const voice = target(long, 'line');
    const snapping = snappingOf(long, voice, end);
    const caught = [0.1, 0.4, 0.7, 1, 1.3, 1.6].map((less) => snap('end', end - less, snapping, 0.25).at);
    expect(caught).toEqual([end, undefined, undefined, undefined, undefined, undefined]);
  });

  it('does not catch on an end that is not seen', () => {
    const long = put(put(story(), 'effect', 4, 3), 'effect', 20, 60);
    const unseen = { ...long, effects: long.effects.map((clip) => (clip.start === 20 ? { ...clip, duration: 60 } : clip)) };
    expect(snappingOf(unseen, target(unseen, 'effect'), 0).places).toEqual([0, 20, 30]);
  });
});
