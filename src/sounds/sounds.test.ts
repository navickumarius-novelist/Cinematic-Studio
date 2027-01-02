import { describe, expect, it } from 'vitest';

import { isCinematic } from '../data/check';
import { type Cinematic, type Sound, isOutdated, newCinematic, soundPieces } from '../data/cinematic';
import { addChapter, addShot, moveShot, removeShot, setLength } from '../editor/shots';
import { add, addLineAt, remove, setContinues, setSpeaker, setText, speakingTime } from '../script/edit';
import { listEntries, toScript } from '../script/script';
import { withRefs, withoutRefs } from '../story/story';
import {
  type FileKind,
  type SoundKind,
  bringInSound,
  cuesOf,
  entryOf,
  follow,
  goalAt,
  goalOf,
  removeSound,
  targetAt,
  targetOfEntry,
} from './sounds';

let count = 0;
const arrived = (duration: number, name = 'Storm theme.mp3'): Sound => ({
  id: crypto.randomUUID(),
  file: crypto.randomUUID(),
  name,
  size: 100 + count++,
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
const at = (cinematic: Cinematic, kind: FileKind, time: number, sound: Sound) =>
  bringInSound(cinematic, sound, goalAt(cinematic, kind, time)!)!;
const on = (cinematic: Cinematic, kind: SoundKind, index: number, sound: Sound) =>
  bringInSound(cinematic, sound, { on: targetAt(cinematic, kind, index)! })!;
const spans = (clips: readonly { start: number; duration: number }[]) => clips.map(({ start, duration }) => [start, duration]);
const withLine = (text: string, time = 1, cinematic = story()) => {
  const { cinematic: added, at: entry } = addLineAt(cinematic, time)!;
  return setText(added, entry!, text)!.cinematic;
};

describe('a voice', () => {
  it('gives the line its length, and what comes after makes room', () => {
    const before = withLine('Who is there?', 5, withLine('Hello'));
    const [first, second] = before.lines;
    const after = on(before, 'line', 0, arrived(8));
    expect(after.lines[0]?.duration).toBe(8);
    expect(after.lines[1]!.start).toBeCloseTo(second!.start + 8 - first!.duration);
    expect(isCinematic(after)).toBe(true);
  });

  it('is out of date once the words or the character change, until they are as they were', () => {
    const spoken = on(withLine('Hello'), 'line', 0, arrived(3));
    const entry = entryOf(spoken, { kind: 'line', at: 0 });
    expect(isOutdated(spoken.lines[0]!)).toBe(false);
    const changed = setText(spoken, entry, 'Hello there, whoever you are')!.cinematic;
    expect(isOutdated(changed.lines[0]!)).toBe(true);
    // It is still as long as its recording.
    expect(changed.lines[0]?.duration).toBe(3);
    expect(isOutdated(setText(changed, entry, 'Hello')!.cinematic.lines[0]!)).toBe(false);
    expect(isOutdated(setSpeaker(spoken, entry, 'Ona')!.cinematic.lines[0]!)).toBe(true);
    // A new one is of what the line says now.
    expect(isOutdated(on(changed, 'line', 0, arrived(4)).lines[0]!)).toBe(false);
  });

  it('is out of date when the line was changed while it was on its way', () => {
    const before = withLine('Hello');
    const goal = goalOf(targetAt(before, 'line', 0)!);
    const changed = setText(before, entryOf(before, { kind: 'line', at: 0 }), 'Goodbye')!.cinematic;
    expect(isOutdated(bringInSound(changed, arrived(3), goal)!.lines[0]!)).toBe(true);
  });

  it('is not out of date when its words are only written down after it', () => {
    const spoken = on(addLineAt(story(), 1)!.cinematic, 'line', 0, arrived(3));
    const written = setText(spoken, entryOf(spoken, { kind: 'line', at: 0 }), 'Hello')!.cinematic;
    expect(isOutdated(written.lines[0]!)).toBe(false);
  });

  it('can be taken away, and the line stays', () => {
    const spoken = on(withLine('Hello'), 'line', 0, arrived(3));
    const silent = removeSound(spoken, targetAt(spoken, 'line', 0)!);
    expect(silent.lines[0]).toMatchObject({ text: 'Hello', duration: 3 });
    expect([silent.lines[0]?.voice, silent.sounds]).toEqual([undefined, undefined]);
  });

  it('moves with its shot, and goes away with it', () => {
    const spoken = on(withLine('Hello'), 'line', 0, arrived(3));
    const [first] = spoken.shots;
    const moved = moveShot(spoken, first!.key!, { chapter: 1, at: 1 })!.cinematic;
    expect(moved.lines[0]?.start).toBe(11);
    expect(cuesOf(moved)).toMatchObject([{ start: 11, duration: 3 }]);
    expect(removeShot(spoken, first!.key!)!.cinematic.sounds).toBeUndefined();
  });
});

describe('a line at the playhead', () => {
  it('stands at that moment, or after the line that is heard then', () => {
    const first = withLine('Something rather long to say here', 2);
    expect(first.lines[0]?.start).toBe(2);
    const second = addLineAt(first, 3)!;
    expect(targetOfEntry(second.cinematic, second.at!)?.at).toBe(1);
    expect(second.cinematic.lines[1]?.start).toBeCloseTo(2 + speakingTime('Something rather long to say here') + 0.5);
  });

  it('stays in the last shot at the very end, and needs a shot', () => {
    const end = addLineAt(story(), 30)!.cinematic;
    expect(end.lines[0]?.start).toBe(29.5);
    expect(addLineAt(newCinematic('Empty', ''), 0)).toBeUndefined();
  });
});

describe('a file for the playhead', () => {
  it('is added there with its own length and name', () => {
    const after = at(story(), 'music', 4, arrived(12));
    expect(after.music).toMatchObject([{ name: 'Storm theme', start: 4, duration: 12 }]);
    expect(isCinematic(after)).toBe(true);
  });

  it('gives way to nothing: one track plays one piece at a time', () => {
    const two = at(at(story(), 'music', 0, arrived(25)), 'music', 20, arrived(8, 'Two.mp3'));
    const three = at(two, 'music', 10, arrived(60, 'Three.mp3'));
    expect(spans(three.music)).toEqual([[0, 10], [10, 10], [20, 8]]);
    // Right where one begins there is no room for another one.
    expect(goalAt(three, 'music', 10.4)).toBeUndefined();
    expect(goalAt(three, 'ambience', 10.4)).toBeDefined();
  });

  it('fills a cue that waits for its sound', () => {
    const written = add(story(), 1, 'music')!;
    const named = setText(written.cinematic, written.at!, 'Harbour theme')!.cinematic;
    const long = at(named, 'music', 7, arrived(60));
    expect(long.music).toMatchObject([{ name: 'Harbour theme', start: 0, duration: 20 }]);
    const short = at(named, 'music', 7, arrived(5));
    expect(spans(short.music)).toEqual([[0, 5]]);
    // A longer one after a shorter one plays to the end of the chapter again.
    expect(spans(on(short, 'music', 0, arrived(60)).music)).toEqual([[0, 20]]);
  });

  it('goes along with its shot while it is on its way, and is not added where there is no room by then', () => {
    const before = story();
    const goal = goalAt(before, 'music', 22)!;
    const longer = setLength(before, before.shots[0]!.key!, 25)!.cinematic;
    expect(bringInSound(longer, arrived(3), goal)!.music[0]?.start).toBe(27);
    expect(bringInSound(at(longer, 'music', 27, arrived(3)), arrived(3), goal)).toBeUndefined();
  });

  it('gives its name to the one it replaces, unless somebody named that', () => {
    const before = at(story(), 'effect', 2, arrived(1, 'door.wav'));
    expect(on(before, 'effect', 0, arrived(1, 'knock.wav')).effects[0]?.name).toBe('knock');
    const named = setText(before, entryOf(before, { kind: 'effect', at: 0 }), 'The door')!.cinematic;
    expect(on(named, 'effect', 0, arrived(1, 'knock.wav')).effects[0]?.name).toBe('The door');
  });

  it('brings a shot into an empty cinematic', () => {
    const after = at(newCinematic('Empty', ''), 'effect', 0, arrived(2));
    expect([after.shots.length, after.effects.length, isCinematic(after)]).toEqual([1, 1, true]);
  });
});

describe('music that goes on', () => {
  /** Music from the first chapter that goes on through the second. */
  const goingOn = (length: number) => {
    const first = at(story(), 'music', 0, arrived(length));
    const second = listEntries(toScript(first)).findLastIndex(({ kind }) => kind === 'picture');
    const added = add(first, second, 'music')!;
    return setContinues(added.cinematic, added.at!, true)!.cinematic;
  };

  it('is one sound, and plays no longer than its file', () => {
    const on = goingOn(60);
    expect(soundPieces(on.music)).toHaveLength(1);
    // The file played only to the end of the cinematic.
    expect(cuesOf(on)).toMatchObject([{ start: 0, duration: 30 }]);
    expect(cuesOf(goingOn(12))).toMatchObject([{ start: 0, duration: 12 }]);
  });

  it('keeps its file when what was before it is removed in the script', () => {
    const on = goingOn(60);
    const rest = remove(on, entryOf(on, { kind: 'music', at: 0 }))!.cinematic;
    expect(rest.music).toMatchObject([{ name: 'Storm theme', sound: on.music[0]!.sound }]);
  });

  it('gives its time back to the one before it, up to the end of its chapter or its file', () => {
    for (const [length, heard] of [[60, 20], [15, 15]] as const) {
      const first = at(story(), 'music', 0, arrived(length, 'a.mp3'));
      const second = at(first, 'music', 10, arrived(60, 'b.mp3'));
      expect(second.music[0]?.duration).toBe(10);
      expect(spans(removeSound(second, targetAt(second, 'music', 1)!).music)).toEqual([[0, heard]]);
    }
  });

  it('is removed whole on the timeline', () => {
    const on = goingOn(60);
    expect(removeSound(on, targetAt(on, 'music', 0)!).music).toEqual([]);
  });

  it('goes on with the new one where that begins in the middle of it', () => {
    const after = at(goingOn(60), 'music', 10, arrived(60, 'Two.mp3'));
    expect(soundPieces(after.music)).toMatchObject([{ duration: 10 }, { name: 'Two', start: 10, duration: 20 }]);
  });
});

describe('finding the same one again', () => {
  const three = () => withLine('Yes', 12, withLine('No', 8, withLine('Yes', 2)));

  it('works when words change, others come before it, or another with its words goes', () => {
    const cinematic = three();
    const last = targetAt(cinematic, 'line', 2)!;
    const entry = entryOf(cinematic, last);
    expect(follow(last, setText(cinematic, entry, 'Yes!')!.cinematic)?.at).toBe(2);
    expect(follow(last, withLine('Perhaps', 0, cinematic))?.at).toBe(3);
  });

  it('tells lines without words apart by where they stand', () => {
    const empty = (time: number, cinematic = story()) => addLineAt(cinematic, time)!.cinematic;
    // Another one is added before it.
    const one = empty(2);
    const wanted = targetAt(one, 'line', 0)!;
    expect(follow(wanted, empty(0, one))?.at).toBe(1);
    // Its shot moves behind the other one.
    const two = empty(21, one);
    const first = targetAt(two, 'line', 0)!;
    const [shotOne, shotTwo] = two.shots;
    const moved = moveShot(two, shotOne!.key!, { chapter: 1, at: 1 })!.cinematic;
    expect(moved.shots[0]?.key).toBe(shotTwo!.key);
    expect(follow(first, moved)?.at).toBe(1);
    // The other one goes.
    expect(follow(first, remove(two, entryOf(two, { kind: 'line', at: 1 }))!.cinematic)?.at).toBe(0);
  });

  it('finds nothing once it is gone, although the next one stands in its place', () => {
    const cinematic = three();
    const no = targetAt(cinematic, 'line', 1)!;
    expect(follow(no, remove(cinematic, entryOf(cinematic, no))!.cinematic)).toBeUndefined();
  });
});

it('leaves a cinematic without files as it was, and an assistant does not lose them', () => {
  const plain = withLine('Hello');
  expect('sounds' in plain).toBe(false);
  const spoken = at(on(plain, 'line', 0, arrived(3)), 'effect', 6, arrived(2));
  expect(withoutRefs(withRefs(spoken))).toEqual(spoken);
});

it('hears everything at its moment, and nothing without a file or after the end', () => {
  const some = at(at(withLine('Hello'), 'effect', 4, arrived(2)), 'ambience', 25, arrived(90));
  expect(cuesOf(some)).toMatchObject([{ start: 25, duration: 5 }, { start: 4, duration: 2 }]);
  const twice = at(at(story(), 'effect', 4, arrived(2)), 'effect', 4, arrived(2));
  expect(new Set(cuesOf(twice).map(({ key }) => key)).size).toBe(2);
});
