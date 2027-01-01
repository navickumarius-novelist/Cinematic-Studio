import { describe, expect, it } from 'vitest';

import { complete } from '../data/belonging';
import { isCinematic } from '../data/check';
import { type Cinematic, type InShot, newCinematic } from '../data/cinematic';
import { sampleCinematic } from '../data/sample';
import { type Edited, add, moveTo, remove, setContinues, setText, startScript } from '../script/edit';
import { sameContent } from '../saving/studio';
import { listEntries, toScript } from '../script/script';
import {
  type Changed,
  addChapter,
  addShot,
  belongings,
  describeShot,
  moveChapter,
  moveShot,
  overlapping,
  placeAt,
  removeChapter,
  removeShot,
  renameChapter,
  scenesOf,
  setLength,
  splitChapter,
  timeOf,
} from './shots';

const done = (changed: Changed | undefined): Changed => {
  if (!changed) throw new Error('Refused');
  expectSound(changed.cinematic);
  return changed;
};
const titles = (cinematic: Cinematic) =>
  scenesOf(cinematic).map(({ title, shots }) => [title, ...shots.map((shot) => shot.title ?? '')].join(' | '));
const keyOf = (cinematic: Cinematic, id: string) => scenesOf(cinematic).flatMap(({ shots }) => shots).find((shot) => shot.id === id)!.key;
const line = (cinematic: Cinematic, text: string) => cinematic.lines.find((item) => item.text === text)!;
const shotOf = (cinematic: Cinematic, item: InShot) => cinematic.shots.find(({ key }) => key === item.shot);

/** What has to be true after any change at all. */
function expectSound(cinematic: Cinematic) {
  expect(isCinematic(cinematic)).toBe(true);
  const { shots, chapters, lines, effects, pauses = [], duration } = cinematic;
  let end = 0;
  for (const shot of shots) {
    expect(shot.start).toBeCloseTo(end, 5);
    expect(shot.duration).toBeGreaterThan(0);
    end = shot.start + shot.duration;
  }
  const voices = lines.map((item) => item.start + item.duration);
  expect(duration).toBeCloseTo(Math.max(end, ...voices), 5);
  let chapterEnd = 0;
  for (const chapter of chapters) {
    expect(chapter.start).toBeCloseTo(chapterEnd, 5);
    chapterEnd = chapter.start + chapter.duration;
  }
  expect(chapterEnd).toBeCloseTo(duration, 5);
  expect(new Set(shots.map(({ id }) => id)).size).toBe(shots.length);
  expect(new Set(shots.map(({ key }) => key)).size).toBe(shots.length);
  for (const item of [...lines, ...effects, ...pauses]) {
    const shot = shotOf(cinematic, item)!;
    expect(item.start).toBeGreaterThanOrEqual(shot.start);
    expect(item.start).toBeLessThan(shot.start + shot.duration);
  }
  // Nothing is left for the next change to put right.
  expect(complete(cinematic)).toEqual(cinematic);
}

describe('cinematics saved before shots could be moved', () => {
  const strip = <T extends InShot>(items: T[]) => items.map((item) => {
    const old = { ...item };
    delete old.shot;
    return old;
  });
  const old: Cinematic = {
    ...sampleCinematic,
    shots: sampleCinematic.shots.map(({ id, start, duration, palette, description }) => ({ id, start, duration, palette, description })),
    lines: strip(sampleCinematic.lines),
    effects: strip(sampleCinematic.effects),
  };

  it('are still taken by the saving service, and shown with the same shots', () => {
    expect(isCinematic(old)).toBe(true);
    expect(scenesOf(old).map(({ shots }) => shots.length)).toEqual([4, 6, 5, 3]);
    expect(belongings(old, keyOf(old, '01C')).map(({ name }) => name)).toEqual(['Effect', 'Ona']);
  });

  it('can be changed on the computer, and lose nothing', () => {
    const { cinematic } = done(moveShot(old, keyOf(old, '01A'), { chapter: 0, at: 2 }));
    const words = ({ lines, music, ambience, effects, shots }: Cinematic) => [
      lines.map(({ text }) => text).sort(), music, ambience, effects.map(({ name }) => name).sort(), shots.map(({ description }) => description).sort(),
    ];
    expect(words(cinematic)).toEqual(words(old));
  });

  it('can be changed on the phone, and then know their shots', () => {
    const at = listEntries(toScript(old)).findIndex(({ kind }) => kind === 'line');
    const { cinematic } = setText(old, at, 'Other words')!;
    expectSound(cinematic);
    expect(shotOf(cinematic, line(cinematic, 'Other words'))?.id).toBe('01A');
  });

  it('get the same keys every time', () => {
    expect(complete(old)).toEqual(complete(old));
    expect(complete(complete(old))).toEqual(complete(old));
  });

  it('are put right when an older copy of the studio moved a line without renaming its shot', () => {
    const moved = { ...sampleCinematic, lines: sampleCinematic.lines.map((item, index) => (index === 0 ? { ...item, start: 7 } : item)) };
    expect(shotOf(complete(moved), complete(moved).lines[0]!)?.id).toBe('01B');
  });
});

describe('adding', () => {
  it('starts an empty cinematic with a chapter and a shot', () => {
    const { cinematic, shot } = done(addShot(newCinematic('Test', ''), undefined));
    expect(cinematic.shots).toMatchObject([{ id: '01A', key: shot, duration: 4 }]);
    expect(cinematic.chapters).toMatchObject([{ title: '', start: 0, duration: 4 }]);
    expect(done(addChapter(newCinematic('Test', ''), undefined)).cinematic).toEqual(cinematic);
  });

  it('puts a shot after another one and makes the cinematic four seconds longer', () => {
    const { cinematic, shot } = done(addShot(sampleCinematic, keyOf(sampleCinematic, '01A')));
    expect(cinematic.shots[1]).toMatchObject({ id: '01B', key: shot, start: 6, duration: 4 });
    expect(cinematic.duration).toBe(sampleCinematic.duration + 4);
    expect(line(cinematic, 'Only one lamp was still lit every night.').start).toBe(12);
    expect(cinematic.music).toEqual(sampleCinematic.music);
    expect(cinematic.ambience).toEqual(sampleCinematic.ambience);
  });

  it('puts a chapter with one shot after the chapter of the chosen shot', () => {
    const { cinematic, shot } = done(addChapter(sampleCinematic, keyOf(sampleCinematic, '01B')));
    expect(cinematic.chapters.map(({ title }) => title)).toEqual(['The harbour', '', 'The lamp', 'The storm', 'Morning']);
    expect(cinematic.shots.find(({ key }) => key === shot)?.id).toBe('02A');
  });

  it('begins a chapter with a shot that is already there', () => {
    const { cinematic } = done(splitChapter(sampleCinematic, keyOf(sampleCinematic, '01C')));
    expect(titles(cinematic).slice(0, 2)).toEqual(['The harbour | Empty harbour | Lamp from below', ' | Ona at the stairs | The keeper']);
    expect(cinematic.lines).toEqual(sampleCinematic.lines);
    expect(splitChapter(sampleCinematic, keyOf(sampleCinematic, '01A'))).toBeUndefined();
  });
});

describe('words', () => {
  it('gives a shot a title and a note, and a chapter another name', () => {
    const key = keyOf(sampleCinematic, '02A');
    const titled = describeShot(describeShot(sampleCinematic, key, { title: 'Glass' }), key, { note: 'Slowly' });
    expect(titled.shots[4]).toMatchObject({ title: 'Glass', note: 'Slowly', description: sampleCinematic.shots[4]?.description });
    const renamed = renameChapter(titled, 1, 'Light');
    expect(titles(renamed)[1]).toMatch(/^Light \| Glass/);
    expectSound(renamed);
  });

  it('leaves no trace of words that were all removed again', () => {
    const before = complete(sampleCinematic);
    const key = keyOf(before, '01C');
    const plain = describeShot(before, key, { title: '', note: '' });
    const written = describeShot(describeShot(plain, key, { title: 'Glass' }), key, { note: 'Slowly' });
    const emptied = describeShot(describeShot(written, key, { title: '' }), key, { note: '' });
    expect(sameContent(emptied, plain)).toBe(true);
    expect(isCinematic(emptied)).toBe(true);
  });
});

describe('moving a chapter', () => {
  it('takes its shots along, and what belongs to them', () => {
    const moved = moveChapter(sampleCinematic, 2, undefined)!;
    expectSound(moved);
    expect(moved.chapters.map(({ title }) => title)).toEqual(['The storm', 'The harbour', 'The lamp', 'Morning']);
    expect(line(moved, 'The storm came in before midnight.').start).toBe(1);
    expect(moved.shots[0]).toMatchObject({ id: '01A', key: '11', title: 'Black clouds' });
    const back = moveChapter(moved, 0, 2)!;
    expect(back).toEqual(complete(sampleCinematic));
  });

  it('cannot go after itself or after one that is not there', () => {
    expect(moveChapter(sampleCinematic, 1, 1)).toBeUndefined();
    expect(moveChapter(sampleCinematic, 1, 9)).toBeUndefined();
    expect(moveChapter(sampleCinematic, 9, 1)).toBeUndefined();
  });
});

describe('moving a shot', () => {
  it('takes its voices and effects along, and leaves music and ambience', () => {
    const { cinematic } = done(moveShot(sampleCinematic, keyOf(sampleCinematic, '01C'), { chapter: 0, at: 0 }));
    expect(titles(cinematic)[0]).toBe('The harbour | Ona at the stairs | Empty harbour | Lamp from below | The keeper');
    expect(line(cinematic, 'Is anybody up there?').start).toBe(3);
    expect(cinematic.effects[0]).toMatchObject({ name: 'Knock', start: 1 });
    expect(line(cinematic, 'The harbour had been quiet for years.').start).toBe(8);
    expect(cinematic.music).toEqual(sampleCinematic.music);
    expect(cinematic.ambience).toEqual(sampleCinematic.ambience);
    expect(cinematic.duration).toBe(sampleCinematic.duration);
  });

  it('goes into another chapter, and numbers follow', () => {
    const { cinematic, shot } = done(moveShot(sampleCinematic, keyOf(sampleCinematic, '01A'), { chapter: 3, at: 3 }));
    expect(cinematic.shots.at(-1)).toMatchObject({ key: shot, id: '04D' });
    expect(cinematic.chapters[1]?.start).toBe(16);
  });

  it('changes nothing where it already stands', () => {
    const key = keyOf(sampleCinematic, '01B');
    expect(moveShot(sampleCinematic, key, { chapter: 0, at: 1 })).toBeUndefined();
    expect(moveShot(sampleCinematic, key, { chapter: 0, at: 2 })).toBeUndefined();
    expect(moveShot(sampleCinematic, key, { chapter: 9, at: 0 })).toBeUndefined();
  });

  it('takes an emptied chapter away and says so', () => {
    const split = done(splitChapter(sampleCinematic, keyOf(sampleCinematic, '01D'))).cinematic;
    const { cinematic, say } = done(moveShot(split, keyOf(split, '02A'), { chapter: 0, at: 0 }));
    expect(cinematic.chapters).toHaveLength(4);
    expect(say).toContain('no shots left');
  });

  it('comes back to where it was', () => {
    const key = keyOf(sampleCinematic, '02B');
    const there = done(moveShot(sampleCinematic, key, { chapter: 3, at: 1 })).cinematic;
    expect(done(moveShot(there, key, { chapter: 1, at: 1 })).cinematic).toEqual(sampleCinematic);
  });
});

describe('where a dragged shot lands', () => {
  const scenes = scenesOf(sampleCinematic);

  it('is before or after the nearer half of a shot, in the chapter of that shot', () => {
    expect(placeAt(scenes, 2)).toEqual({ chapter: 0, at: 0 });
    expect(placeAt(scenes, 4)).toEqual({ chapter: 0, at: 1 });
    expect(placeAt(scenes, 21)).toEqual({ chapter: 0, at: 4 });
    expect(placeAt(scenes, 23)).toEqual({ chapter: 1, at: 0 });
    expect(placeAt(scenes, 999)).toEqual({ chapter: 3, at: 3 });
    expect(placeAt(scenes, -5)).toEqual({ chapter: 0, at: 0 });
    expect(placeAt([], 1)).toBeUndefined();
  });

  it('is shown at the right moment', () => {
    expect(timeOf(scenes, { chapter: 0, at: 1 })).toBe(6);
    expect(timeOf(scenes, { chapter: 3, at: 3 })).toBe(100);
  });
});

describe('the length of a shot', () => {
  const key = keyOf(sampleCinematic, '01D');

  it('moves everything after it, but not music and ambience', () => {
    const { cinematic } = done(setLength(sampleCinematic, key, 6));
    expect(cinematic.duration).toBe(sampleCinematic.duration + 2);
    expect(line(cinematic, 'Why do you keep it burning?').start).toBe(25);
    expect(line(cinematic, 'Mind the third step.').start).toBe(18);
    expect(cinematic.music).toEqual(sampleCinematic.music);
  });

  it('never cuts a voice: it goes on over the next shot', () => {
    const { cinematic } = done(setLength(sampleCinematic, keyOf(sampleCinematic, '01A'), 2));
    expect(line(cinematic, 'The harbour had been quiet for years.')).toMatchObject({ start: 1, duration: 5 });
    expect(line(cinematic, 'Only one lamp was still lit every night.').start).toBe(4);
    expect([...overlapping(cinematic.lines)]).toEqual([0, 1]);
  });

  it('keeps what starts late inside the shot, and puts it back when there is room', () => {
    const third = keyOf(sampleCinematic, '01C');
    const { cinematic: short } = done(setLength(sampleCinematic, third, 2));
    expect(line(short, 'Is anybody up there?')).toMatchObject({ start: 12.5, offset: 3 });
    const { cinematic: some } = done(setLength(short, third, 3));
    expect(line(some, 'Is anybody up there?')).toMatchObject({ start: 13.5, offset: 3 });
    expect(done(setLength(some, third, 7)).cinematic).toEqual(sampleCinematic);
  });

  it('keeps the last picture until the voice has ended', () => {
    const last = keyOf(sampleCinematic, '04C');
    const { cinematic } = done(setLength(sampleCinematic, last, 2));
    expect(cinematic.shots.at(-1)).toMatchObject({ start: 93, duration: 2 });
    expect(cinematic.duration).toBe(98);
  });

  it('is at least half a second, and refuses what is not a number', () => {
    expect(done(setLength(sampleCinematic, key, 0)).cinematic.shots[3]?.duration).toBe(0.5);
    expect(setLength(sampleCinematic, key, Number.NaN)).toBeUndefined();
    expect(setLength(sampleCinematic, key, 4)).toBeUndefined();
    expect(setLength(sampleCinematic, 'gone', 4)).toBeUndefined();
  });
});

describe('removing', () => {
  it('takes the voices and effects of a shot with it', () => {
    const { cinematic, say, shot } = done(removeShot(sampleCinematic, keyOf(sampleCinematic, '01C')));
    expect(line(cinematic, 'Is anybody up there?')).toBeUndefined();
    expect(cinematic.effects.map(({ name }) => name)).not.toContain('Knock');
    expect(line(cinematic, 'Mind the third step.').start).toBe(11);
    expect(cinematic.music).toEqual(sampleCinematic.music);
    expect(say).toBe('Shot 01C removed with its 2 sounds.');
    expect(shot).toBe(keyOf(sampleCinematic, '01D'));
  });

  it('keeps the only shot', () => {
    const { cinematic, shot } = addShot(newCinematic('Test', ''), undefined)!;
    expect(removeShot(cinematic, shot)).toBeUndefined();
    expect(removeChapter(cinematic, 0)).toBeUndefined();
  });

  it('keeps the shots of a chapter', () => {
    const second = done(removeChapter(sampleCinematic, 1)).cinematic;
    expect(scenesOf(second).map(({ title, shots }) => [title, shots.length])).toEqual([['The harbour', 10], ['The storm', 5], ['Morning', 3]]);
    const first = done(removeChapter(sampleCinematic, 0)).cinematic;
    expect(scenesOf(first)[0]).toMatchObject({ title: 'The lamp', start: 0 });
    for (const { lines, music, duration } of [first, second]) {
      expect({ lines, music, duration }).toEqual({ lines: sampleCinematic.lines, music: sampleCinematic.music, duration: 100 });
    }
  });
});

describe('voice lines on top of each other', () => {
  const at = (start: number, duration: number) => ({ start, duration, speaker: '', text: '' });

  it('are all found, also under one long line', () => {
    expect([...overlapping([at(0, 10), at(1, 1), at(5, 1), at(10, 1)])].sort()).toEqual([0, 1, 2]);
    expect(overlapping([at(0, 1), at(1, 1)]).size).toBe(0);
    expect(overlapping([]).size).toBe(0);
  });
});

describe('the phone after the computer', () => {
  const find = (cinematic: Cinematic, text: string) =>
    listEntries(toScript(cinematic)).findIndex((entry) => entry.kind === 'line' && entry.item.text === text);

  it('does not pull apart lines elsewhere that the computer put on top of each other', () => {
    const { cinematic } = done(setLength(sampleCinematic, keyOf(sampleCinematic, '03A'), 1));
    const count = overlapping(cinematic.lines).size;
    expect(count).toBeGreaterThan(0);
    const { cinematic: after } = setText(cinematic, find(cinematic, 'Somebody was looking.'), 'Somebody was looking')!;
    expect(overlapping(after.lines).size).toBe(count);
    expect(after.lines.slice(0, 12)).toEqual(cinematic.lines.slice(0, 12));
  });

  it('leaves music alone that reaches past the last picture', () => {
    let cinematic = done(setLength(sampleCinematic, keyOf(sampleCinematic, '04A'), 1)).cinematic;
    for (const id of ['03E', '03D', '03C', '03B']) cinematic = done(removeShot(cinematic, keyOf(cinematic, id))).cinematic;
    const at = find(cinematic, 'Somebody usually is.');
    const { cinematic: after } = setText(cinematic, at, 'Somebody usually is!')!;
    expect(after.duration).toBe(cinematic.duration);
    expect(after.music).toEqual(cinematic.music);
    expect(after.ambience).toEqual(cinematic.ambience);
  });
});

describe('any changes one after another, on both devices', () => {
  const dice = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('keep the cinematic whole (%i)', (seed) => {
    const roll = dice(seed);
    const pick = (count: number) => Math.floor(roll() * count);
    let now = seed % 2 ? sampleCinematic : startScript(newCinematic('Test', '')).cinematic;
    for (let turn = 0; turn < 200; turn += 1) {
      const shots = scenesOf(now).flatMap((scene) => scene.shots);
      const { key } = shots[pick(shots.length)]!;
      const chapter = pick(now.chapters.length);
      const rows = listEntries(toScript(now)).length;
      const kinds = ['line', 'pause', 'music', 'ambience', 'effect', 'picture'] as const;
      const actions: (() => Changed | Edited | undefined)[] = [
        () => addShot(now, key),
        () => addChapter(now, key),
        () => splitChapter(now, key),
        () => removeShot(now, key),
        () => removeChapter(now, chapter),
        () => moveShot(now, key, { chapter, at: pick(3) }),
        () => setLength(now, key, roll() * 9),
        () => setLength(now, key, roll() * 3),
        () => add(now, pick(rows), kinds[pick(kinds.length)]!),
        () => setText(now, pick(rows), 'word '.repeat(pick(12))),
        () => moveTo(now, pick(rows), pick(rows)),
        () => remove(now, pick(rows)),
        () => setContinues(now, pick(rows), roll() < 0.7),
      ];
      const action = pick(actions.length);
      const before = now;
      const next = actions[action]!();
      if (!next) continue;
      now = next.cinematic;
      expectSound(now);
      for (const track of [now.music, now.ambience]) {
        track.forEach((clip, index) => {
          if (!clip.continues) return;
          const earlier = track[index - 1]!;
          expect(earlier.name).toBe(clip.name);
          expect(earlier.start + earlier.duration).toBeCloseTo(clip.start, 5);
        });
      }
      if (action < 8) expect([now.music, now.ambience]).toEqual([before.music, before.ambience]);
    }
  });
});
