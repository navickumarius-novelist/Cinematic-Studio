import { describe, expect, it } from 'vitest';

import { isCinematic } from '../data/check';
import { type Cinematic, type InShot, newCinematic, soundPieces } from '../data/cinematic';
import { sampleCinematic } from '../data/sample';
import { putTogether, takeApart } from './board';
import {
  type Addable,
  type Edited,
  add,
  moveTo,
  remove,
  setContinues,
  setSpeaker,
  setText,
  speakingTime,
  startScript,
} from './edit';
import { type Entry, isLong, listEntries, toScript } from './script';

const entries = (cinematic: Cinematic) => listEntries(toScript(cinematic));
const label = ({ kind, item }: Entry) => {
  if (kind === 'chapter') return `# ${item.title}`;
  if (kind === 'picture') return `[${item.description ?? ''}]`;
  return kind === 'line' || kind === 'pause' ? item.text : item.name;
};
const script = (cinematic: Cinematic) => entries(cinematic).map(label);
const find = (cinematic: Cinematic, text: string) => {
  const at = script(cinematic).indexOf(text);
  if (at < 0) throw new Error(`No "${text}" in ${script(cinematic).join(' | ')}`);
  return at;
};
const done = (edited: Edited | undefined): Required<Edited> => {
  if (edited?.at === undefined) throw new Error('Refused');
  return { cinematic: edited.cinematic, at: edited.at };
};

/** A script written from nothing: "# " a chapter, "[" a picture, "~" music, "!" an effect, "-" a silence. */
function write(...rows: string[]): Cinematic {
  let now = done(startScript(newCinematic('Test', '')));
  const kinds: Record<string, Addable> = {
    '#': 'chapter',
    '[': 'picture',
    '~': 'music',
    '=': 'ambience',
    '!': 'effect',
    '-': 'pause',
  };
  rows.forEach((text, index) => {
    const kind = kinds[text[0]!] ?? 'line';
    if (index > 0) now = done(add(now.cinematic, now.at, kind));
    else if (kind !== 'line') {
      now = done(add(remove(now.cinematic, now.at)!.cinematic, 1, kind));
    }
    const words = text.replace(/^# |^\[|\]$/g, '');
    now = done(setText(now.cinematic, now.at, words));
    if (text.startsWith('#')) now.at += 1;
  });
  return now.cinematic;
}

function expectSound(cinematic: Cinematic) {
  const { chapters, shots, lines, pauses = [], music, ambience, duration } = cinematic;
  expect(isCinematic(cinematic)).toBe(true);
  // The last picture stays until the last voice has ended.
  const voices = lines.map((item) => item.start + item.duration);
  const shotsEnd = (shots.at(-1)?.start ?? 0) + (shots.at(-1)?.duration ?? 0);
  expect(duration).toBeCloseTo(Math.max(shotsEnd, ...voices), 5);
  for (const [items, whole] of [[chapters, duration], [shots, shotsEnd]] as const) {
    let end = 0;
    for (const item of items) {
      expect(item.start).toBeCloseTo(end, 5);
      expect(item.duration).toBeGreaterThan(0);
      end = item.start + item.duration;
    }
    expect(end).toBeCloseTo(whole, 5);
  }
  const speech = [...lines, ...pauses].sort((a, b) => a.start - b.start);
  for (const items of [speech, music, ambience]) {
    items.forEach((item, index) => {
      expect(item.duration).toBeGreaterThan(0);
      const next = items[index + 1];
      if (next) expect(item.start + item.duration).toBeLessThanOrEqual(next.start + 0.011);
    });
  }
  expect(new Set(shots.map(({ id }) => id)).size).toBe(shots.length);
}

describe('taking a cinematic apart', () => {
  it('changes nothing by itself', () => {
    expect(putTogether(sampleCinematic, takeApart(sampleCinematic).board).cinematic).toEqual(
      sampleCinematic,
    );
  });

  it('gives a picture to words that have none', () => {
    const loose = {
      ...newCinematic('Test', ''),
      duration: 9,
      lines: [{ speaker: 'Ona', text: 'Alone', start: 5, duration: 2 }],
    };
    const { cinematic, at } = done(setText(loose, 0, 'Not alone'));
    expect(script(cinematic)).toEqual(['# ', '[]', 'Not alone']);
    expect(at).toBe(2);
    expectSound(cinematic);
  });
});

describe('an empty script', () => {
  it('starts with a chapter, a picture and a line to write', () => {
    const { cinematic, at } = done(startScript(newCinematic('Test', '')));
    expect(entries(cinematic).map(({ kind }) => kind)).toEqual(['chapter', 'picture', 'line']);
    expect(at).toBe(2);
    expect(cinematic.shots[0]?.id).toBe('01A');
    expectSound(cinematic);
  });

  it('can grow into a whole script', () => {
    const rows = ['One', '~Theme', 'Two', '[Sea]', '!Knock', 'Three', '-Quiet', '# Next', 'Four'];
    const cinematic = write(...rows);
    expect(script(cinematic)).toEqual([
      '# ', '[]', 'One', '~Theme', 'Two', '[Sea]', '!Knock', 'Three', '-Quiet', '# Next', '[]', 'Four',
    ]);
    expect(cinematic.shots.map(({ id }) => id)).toEqual(['01A', '01B', '02A']);
    expectSound(cinematic);
  });
});

describe('changing words', () => {
  it('moves everything after a line that got longer, and keeps the gaps', () => {
    const at = find(sampleCinematic, 'Is anybody up there?');
    const words = 'Is anybody up there? I have come a very long way to see the light.';
    const { cinematic } = done(setText(sampleCinematic, at, words));
    const longer = speakingTime(words) - speakingTime('Is anybody up there?');
    const line = (text: string) => cinematic.lines.find((item) => item.text === text);
    expect(line(words)?.start).toBe(14);
    expect(line(words)?.duration).toBeCloseTo(2.5 + longer);
    // The picture begins at 11 and lasts a second longer than the words.
    expect(cinematic.shots[2]?.duration).toBeCloseTo(14 + 2.5 + longer + 1 - 11);
    const moved = cinematic.duration - sampleCinematic.duration;
    expect(line('Mind the third step.')?.start).toBeCloseTo(18 + moved);
    expectSound(cinematic);
  });

  it('comes back to the same times when the words do', () => {
    const at = find(sampleCinematic, 'Hold the light steady.');
    const longer = done(setText(sampleCinematic, at, 'Hold the light steady, and do not look away from the water until I say so.'));
    expect(longer.cinematic.duration).toBeGreaterThan(sampleCinematic.duration);
    const back = done(setText(longer.cinematic, longer.at, 'Hold the light steady.'));
    expect(back.cinematic).toEqual(sampleCinematic);
  });

  it('lets the picture get shorter again, but not too short', () => {
    const long = write('A line that takes a good while to say, so the picture has to wait for it.');
    expect(long.duration).toBeGreaterThan(6);
    const { cinematic } = done(setText(long, 2, 'Short.'));
    expect(cinematic.duration).toBe(4);
  });

  it('lets music that covers a longer line go on with it', () => {
    const at = find(sampleCinematic, 'The harbour had been quiet for years.');
    const { cinematic } = done(setText(sampleCinematic, at, 'The harbour had been quiet. '.repeat(9)));
    const longer = cinematic.duration - sampleCinematic.duration;
    expect(cinematic.music[0]?.duration).toBeCloseTo(40 + longer);
    expect(cinematic.music[2]?.start).toBeCloseTo(80 + longer);
  });

  it('works for every kind of row, and for the character', () => {
    let { cinematic } = done(setText(sampleCinematic, 0, 'Harbour'));
    cinematic = done(setText(cinematic, 1, 'Dusk.')).cinematic;
    cinematic = done(setText(cinematic, 2, 'New theme')).cinematic;
    const at = find(cinematic, 'The harbour had been quiet for years.');
    cinematic = done(setSpeaker(cinematic, at, 'Ona')).cinematic;
    expect(cinematic.chapters[0]?.title).toBe('Harbour');
    expect(cinematic.shots[0]?.description).toBe('Dusk.');
    expect(cinematic.music[0]?.name).toBe('New theme');
    expect(cinematic.lines[0]?.speaker).toBe('Ona');
    expect(cinematic.duration).toBe(sampleCinematic.duration);
    expect(setSpeaker(cinematic, 0, 'Ona')).toBeUndefined();
  });
});

describe('adding', () => {
  it('puts a picture between lines, and what is below goes under it', () => {
    const before = write('One', 'Two', 'Three');
    const { cinematic, at } = done(add(before, find(before, 'One'), 'picture'));
    expect(script(cinematic)).toEqual(['# ', '[]', 'One', '[]', 'Two', 'Three']);
    expect(at).toBe(3);
    expectSound(cinematic);
  });

  it('begins a chapter at the picture right below, or at a new one', () => {
    const before = write('One', '[Sea]', 'Two');
    const there = done(add(before, find(before, 'One'), 'chapter'));
    expect(script(there.cinematic)).toEqual(['# ', '[]', 'One', '# ', '[Sea]', 'Two']);
    const end = done(add(before, find(before, 'Two'), 'chapter'));
    expect(script(end.cinematic)).toEqual(['# ', '[]', 'One', '[Sea]', 'Two', '# ', '[]']);
    expect(end.at).toBe(5);
    expectSound(end.cinematic);
  });

  it('puts a picture right below a heading', () => {
    const { cinematic, at } = done(add(write('One'), 0, 'picture'));
    expect(entries(cinematic).map(({ kind }) => kind)).toEqual(['chapter', 'picture', 'picture', 'line']);
    expect(at).toBe(1);
  });

  it('lets music play to the end of its chapter, however long that gets', () => {
    const cinematic = write('~Theme', 'One', '[Sea]', 'Two', '# Next', 'Three');
    const [theme] = cinematic.music;
    expect(theme!.start + theme!.duration).toBeCloseTo(cinematic.chapters[1]!.start);
  });

  it('ends music where the next begins', () => {
    const cinematic = write('~One', 'Words', '~Two', 'More words');
    const [one, two] = cinematic.music;
    expect(one!.start + one!.duration).toBeCloseTo(two!.start);
  });
});

describe('music and what follows it', () => {
  const ends = ({ music }: Cinematic) => music.map(({ start, duration }) => start + duration);
  const two = write('~One', 'Words', '~Two', 'More words');

  it('stays together when the words between get longer', () => {
    const at = find(two, 'Words');
    const { cinematic } = done(setText(two, at, 'Words that take a good deal longer to say than before.'));
    expect(cinematic.music[1]!.start).toBeGreaterThan(two.music[1]!.start);
    expect(ends(cinematic)[0]).toBeCloseTo(cinematic.music[1]!.start);
  });

  it('stays together when the second one moves', () => {
    const { cinematic } = done(moveTo(two, find(two, '~Two'), find(two, 'More words')));
    expect(ends(cinematic)[0]).toBeCloseTo(cinematic.music[1]!.start);
  });

  it('plays on when the second one is removed', () => {
    const { cinematic } = remove(two, find(two, '~Two'))!;
    expect(ends(cinematic)).toEqual([cinematic.duration]);
  });

  it('ends with the chapter it was moved into', () => {
    const before = write('One', '# Next', '~Theme', 'Two');
    const { cinematic } = done(moveTo(before, find(before, '~Theme'), find(before, 'One')));
    expect(ends(cinematic)[0]).toBeCloseTo(cinematic.chapters[1]!.start);
  });
});

describe.each([
  { kind: 'music', sign: '~' },
  { kind: 'ambience', sign: '=' },
] as const)('$kind that goes on', ({ kind, sign }) => {
  const [theme, other] = [`${sign}Theme`, `${sign}Other`];
  const track = (cinematic: Cinematic) => cinematic[kind];
  const before = write(theme, 'One', '# Next', 'Two', other, 'Three');
  const { cinematic: on, at } = done(setContinues(before, find(before, other), true));
  const ends = (cinematic: Cinematic) => track(cinematic).map(({ start, duration }) => start + duration);

  it('is one piece from the first chapter through the second', () => {
    expect(ends(before)[0]).toBeCloseTo(before.chapters[1]!.start);
    expect(ends(on)[0]).toBeCloseTo(track(on)[1]!.start);
    const [piece, ...others] = soundPieces(track(on));
    expect(others).toEqual([]);
    expect(piece).toMatchObject({ name: theme, start: 0 });
    expect(piece!.duration).toBeCloseTo(on.duration);
    expectSound(on);
  });

  it('takes the name of the one before it, and keeps up with it', () => {
    expect(track(on)[1]!.name).toBe(theme);
    const { cinematic } = done(setText(on, find(on, theme), 'Renamed'));
    expect(track(cinematic).map(({ name }) => name)).toEqual(['Renamed', 'Renamed']);
    expect(setText(on, at, 'Its own')).toBeUndefined();
  });

  it('gives way to another one, and the first ends with its own chapter again', () => {
    const { cinematic } = done(setContinues(on, at, false));
    expect(track(cinematic)[1]).toMatchObject({ name: '' });
    expect(track(cinematic)[1]).not.toHaveProperty('continues');
    expect(ends(cinematic)).toEqual(ends(before));
    expect(ends(remove(on, at)!.cinematic)).toEqual([ends(before)[0]]);
  });

  it('starts by itself once nothing is before it', () => {
    const { cinematic } = remove(on, find(on, theme))!;
    expect(track(cinematic)).toHaveLength(1);
    expect(track(cinematic)[0]).toMatchObject({ name: theme });
    expect(track(cinematic)[0]).not.toHaveProperty('continues');
    expect(setContinues(before, find(before, theme), true)).toBeUndefined();
  });

  it('leaves no silence before another one that starts in the middle of it', () => {
    const long = write(theme, 'One', '# Next', 'Two', 'Three', '# Last', 'Four', other);
    const going = done(setContinues(long, find(long, other), true)).cinematic;
    const expectNoSilence = ({ cinematic }: Required<Edited>) => {
      const [first, second] = track(cinematic);
      expect(second!.start).toBeGreaterThan(cinematic.chapters[1]!.start);
      expect(first!.start + first!.duration).toBeCloseTo(second!.start);
    };
    const added = done(add(going, find(going, 'Two'), kind));
    expectNoSilence(added);
    const aside = done(moveTo(added.cinematic, added.at, find(added.cinematic, 'Four')));
    expectNoSilence(done(moveTo(aside.cinematic, aside.at, find(aside.cinematic, 'Two'))));
  });

  it('is put right after a version of the app that did not know it', () => {
    const [first, second] = track(on);
    const renamed = { ...on, [kind]: [{ ...first!, name: 'Renamed' }, second!] };
    expect(script(renamed).filter((text) => text === 'Renamed')).toHaveLength(2);
    const alone = entries({ ...on, [kind]: [second!] }).find((entry) => entry.kind === kind);
    expect(alone?.item).not.toHaveProperty('continues');
  });

  it('changes nothing when the same is chosen again', () => {
    expect(done(setContinues(on, at, true)).cinematic).toEqual(on);
    expect(done(setContinues(before, find(before, other), false)).cinematic).toEqual(before);
  });

  it('is saved with a mark that is yes or no, or with none as in older cinematics', () => {
    const marked = (continues: unknown) => ({ ...on, [kind]: [{ ...track(on)[0]!, continues }] });
    expect([undefined, true, false, 'yes', null].map((mark) => isCinematic(marked(mark)))).toEqual([true, true, true, false, false]);
  });

  it('leaves the other kind alone', () => {
    const both = write('~Theme', '=Theme', 'One', '# Next', 'Two', '~Other', '=Other');
    const beside = kind === 'music' ? 'ambience' : 'music';
    const going = done(setContinues(both, find(both, other), true)).cinematic;
    expect(track(going)[1]).toMatchObject({ name: theme, continues: true });
    expect(going[beside]).toEqual(both[beside]);
    // The first one of a kind has nothing to go on with, whatever the other kind does before it.
    const mixed = write(kind === 'music' ? '=Sea' : '~Song', 'One', other);
    expect(setContinues(mixed, find(mixed, other), true)).toBeUndefined();
  });
});

describe('moving', () => {
  it('puts a line into another shot, and back', () => {
    const before = write('One', '[Sea]', 'Two');
    const down = done(moveTo(before, find(before, 'One'), find(before, '[Sea]')));
    expect(script(down.cinematic)).toEqual(['# ', '[]', '[Sea]', 'One', 'Two']);
    const up = done(moveTo(down.cinematic, down.at, 1));
    expect(script(up.cinematic)).toEqual(['# ', '[]', 'One', '[Sea]', 'Two']);
    expectSound(up.cinematic);
  });

  it('swaps cues that start together', () => {
    const before = write('~Theme', '=Sea', 'Words');
    const { cinematic } = done(moveTo(before, find(before, '=Sea'), 1));
    expect(script(cinematic).slice(2)).toEqual(['=Sea', '~Theme', 'Words']);
  });

  it('goes past several rows at once, both ways', () => {
    const before = write('One', 'Two', 'Three');
    const down = done(moveTo(before, find(before, 'One'), find(before, 'Three')));
    expect(script(down.cinematic).slice(2)).toEqual(['Two', 'Three', 'One']);
    const up = done(moveTo(down.cinematic, down.at, 1));
    expect(script(up.cinematic).slice(2)).toEqual(['One', 'Two', 'Three']);
  });

  it('crosses into another chapter, also when dropped on its heading', () => {
    const before = write('One', '# Next', 'Two');
    const up = done(moveTo(before, find(before, 'Two'), find(before, 'One')));
    expect(script(up.cinematic)).toEqual(['# ', '[]', 'One', 'Two', '# Next', '[]']);
    const down = done(moveTo(before, find(before, 'One'), find(before, '# Next')));
    expect(script(down.cinematic)).toEqual(['# ', '[]', '# Next', '[]', 'One', 'Two']);
  });

  it('changes nothing when dropped where it was, and leaves headings alone', () => {
    const before = write('One', 'Two');
    const at = find(before, 'Two');
    expect(moveTo(before, at, at)).toBeUndefined();
    expect(moveTo(before, at, at - 1)).toBeUndefined();
    expect(moveTo(before, 0, at)).toBeUndefined();
    expect(moveTo(before, at, 99)).toBeUndefined();
  });
});

/** Words that stay where they are stand under another picture after pictures change places. */
const unnamed = ({ lines, pauses, effects, ...rest }: Cinematic) => {
  const strip = <T extends InShot>(items: T[] = []) => items.map((item) => ({ ...item, shot: undefined }));
  return { ...rest, lines: strip(lines), pauses: strip(pauses), effects: strip(effects) };
};

describe('moving a picture', () => {
  const before = write('[Sea]', '~Theme', 'One', '[Lamp]', 'Two that is a good deal longer to say', '# Next', '[Boat]', 'Three');
  const rest = (cinematic: Cinematic) => {
    const { lines, music, chapters, duration } = unnamed(cinematic);
    return { lines, music, chapters, duration };
  };

  it('changes the order of the pictures and nothing else', () => {
    const { cinematic, at } = done(moveTo(before, find(before, '[Boat]'), find(before, '[Sea]')));
    const pictures = (all: Cinematic) => all.shots.map(({ description }) => description).filter(Boolean);
    expect(pictures(before)).toEqual(['Sea', 'Lamp', 'Boat']);
    expect(pictures(cinematic)).toEqual(['Boat', 'Sea', 'Lamp']);
    expect(rest(cinematic)).toEqual(rest(before));
    expect(label(entries(cinematic)[at]!)).toBe('[Boat]');
    expectSound(cinematic);
  });

  it('takes the place of the picture whose words it is dropped on', () => {
    const { cinematic } = done(moveTo(before, find(before, '[Sea]'), find(before, 'Three')));
    expect(cinematic.shots.at(-1)?.description).toBe('Sea');
  });

  it('passes the rows right below and above it, one or several', () => {
    const shots = write('[Sea]', 'One', '[Lamp]', '=Wind', '!Knock', 'Two');
    const down = done(moveTo(shots, find(shots, '[Lamp]'), find(shots, '=Wind')));
    expect(script(down.cinematic)).toEqual(['# ', '[]', '[Sea]', 'One', '=Wind', '[Lamp]', '!Knock', 'Two']);
    expect(label(entries(down.cinematic)[down.at]!)).toBe('[Lamp]');
    expectSound(down.cinematic);
    const end = done(moveTo(shots, find(shots, '[Lamp]'), find(shots, 'Two')));
    expect(script(end.cinematic)).toEqual(['# ', '[]', '[Sea]', 'One', '=Wind', '!Knock', 'Two', '[Lamp]']);
    expectSound(end.cinematic);
    const up = done(moveTo(end.cinematic, end.at, find(end.cinematic, 'One')));
    expect(script(up.cinematic)).toEqual(['# ', '[]', '[Sea]', '[Lamp]', 'One', '=Wind', '!Knock', 'Two']);
    expectSound(up.cinematic);
  });

  it('leaves the sounds it passes as long as they were, and as they lay over the words', () => {
    const one = write('[Sea]', 'One', '[Lamp]', 'Two', '!Knock', '=Wind', 'Three');
    const shot = one.shots.find(({ description }) => description === 'Lamp')!;
    const [line] = one.lines.filter(({ text }) => text === 'Two');
    // As made on the timeline: a knock during the line, and wind that ends before the picture does.
    const timed: Cinematic = {
      ...one,
      effects: one.effects.map((clip) => ({ ...clip, start: line!.start + 0.5, offset: undefined })),
      ambience: one.ambience.map((clip) => ({ ...clip, start: line!.start + 0.7, duration: 1.5 })),
    };
    const between = (all: Cinematic) => {
      const two = all.lines.find(({ text }) => text === 'Two')!;
      return [all.effects[0]!, all.ambience[0]!].map(({ start, duration }) => [
        Math.round((start - two.start) * 100) / 100,
        duration,
      ]);
    };
    expect(between(timed)).toEqual([[0.5, 2], [0.7, 1.5]]);
    expect(shot.start).toBeLessThan(line!.start);
    const down = done(moveTo(timed, find(timed, '[Lamp]'), find(timed, '=Wind')));
    expect(between(down.cinematic)).toEqual(between(timed));
    expectSound(down.cinematic);
    const up = done(moveTo(down.cinematic, down.at, find(down.cinematic, 'Two')));
    expect(script(up.cinematic)).toEqual(script(timed));
    expect(between(up.cinematic)).toEqual(between(timed));
    expectSound(up.cinematic);
  });

  it('leaves a sound that plays through the next chapter playing to its end', () => {
    const one = write('[Sea]', 'One', '[Lamp]', '=Wind', 'Two', '# Next', 'Three');
    const long: Cinematic = {
      ...one,
      ambience: one.ambience.map((clip) => ({ ...clip, duration: one.duration - clip.start })),
    };
    const end = ({ ambience: [wind] }: Cinematic) => wind!.start + wind!.duration;
    const passed = done(moveTo(long, find(long, '[Lamp]'), find(long, 'Two'))).cinematic;
    expect(end(passed)).toBeCloseTo(passed.duration);
    for (const below of ['One', 'Two', 'Three']) {
      const moved = done(moveTo(long, find(long, '=Wind'), find(long, below))).cinematic;
      expect(end(moved)).toBeCloseTo(moved.duration);
    }
  });

  it('lets what it passes wait together for what stands there already', () => {
    const words = write('[Sea]', '!Bell', '=Wind', '[Lamp]', 'Two that is a good deal longer to say', '!Knock');
    const between = (all: Cinematic) => all.effects.at(-1)!.start - all.lines[0]!.start;
    const down = done(moveTo(words, find(words, '[Lamp]'), find(words, '!Knock'))).cinematic;
    expect(between(down)).toBeCloseTo(between(words));

    const songs = write('[Sea]', '~Dawn', '[Lamp]', '~Storm', '!Knock', 'Two');
    const after = ({ music, effects, lines }: Cinematic) =>
      [effects[0]!.start, lines[0]!.start].map((start) => Math.round((start - music.at(-1)!.start) * 10) / 10);
    const all = done(moveTo(songs, find(songs, '[Lamp]'), find(songs, 'Two'))).cinematic;
    expect(after(all)).toEqual(after(songs));
  });

  it('stays at the beginning of its chapter', () => {
    const two = write('One', '# Next', 'Two');
    expect(moveTo(two, 1, find(two, 'One'))).toBeUndefined();
    expect(moveTo(two, find(two, '# Next') + 1, find(two, 'Two'))).toBeUndefined();
  });
});

describe('removing', () => {
  it('closes the hole a line leaves', () => {
    const before = write('One', 'Two', 'Three');
    const cinematic = remove(before, find(before, 'Two'))!.cinematic;
    expect(script(cinematic)).toEqual(['# ', '[]', 'One', 'Three']);
    expect(cinematic.lines[1]?.start).toBe(before.lines[1]?.start);
  });

  it('gives what stood under a picture to the one before it', () => {
    const before = write('One', '[Sea]', 'Two');
    const { cinematic, at } = remove(before, find(before, '[Sea]'))!;
    expect(script(cinematic)).toEqual(['# ', '[]', 'One', 'Two']);
    expect(at).toBeUndefined();
    expectSound(cinematic);
  });

  it('leaves the first picture alone when no chapter comes before it', () => {
    const cinematic = { ...write('One'), chapters: [] };
    expect(remove(cinematic, 0)).toBeUndefined();
  });

  it('keeps the first heading, and the picture a chapter begins with', () => {
    const before = write('One', '# Next', 'Two');
    expect(remove(before, 0)).toBeUndefined();
    expect(remove(before, 1)).toBeUndefined();
    expect(script(remove(before, find(before, '# Next'))!.cinematic)).toEqual([
      '# ', '[]', 'One', '[]', 'Two',
    ]);
  });
});

describe('any edits one after another', () => {
  /** The same numbers every time, so a failure can be repeated. */
  const dice = (seed: number) => () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  const kinds: Addable[] = ['line', 'line', 'pause', 'picture', 'music', 'ambience', 'effect', 'chapter'];

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('keep the script in the written order and in time (%i)', (seed) => {
    const roll = dice(seed);
    const pick = (count: number) => Math.floor(roll() * count);
    let now = seed % 2 ? sampleCinematic : startScript(newCinematic('Test', '')).cinematic;
    for (let turn = 0; turn < 150; turn++) {
      const before = script(now);
      const at = pick(before.length);
      const kind = entries(now)[at]!.kind;
      const action = pick(4);
      if (action === 0) {
        const added = kinds[pick(kinds.length)]!;
        const next = done(add(now, at, added));
        const named = done(setText(next.cinematic, next.at, `new ${turn} ` + 'word '.repeat(pick(12))));
        const after = script(named.cinematic).filter((_, index) => index !== named.at);
        // A chapter may bring its picture along.
        if (added !== 'chapter') expect(after).toEqual(before);
        now = named.cinematic;
      } else if (action === 1) {
        const below = Math.floor(roll() * before.length);
        const next = moveTo(now, at, below);
        if (!next) continue;
        const after = script(next.cinematic);
        const passed = entries(now).slice(Math.min(at, below), Math.max(at, below) + 1);
        const near = passed.every((row, index) => row.kind !== 'chapter' && (row.kind !== 'picture' || index === (at < below ? 0 : passed.length - 1)));
        if (kind === 'picture' && near) {
          const moved = [...before];
          moved.splice(below, 0, ...moved.splice(at, 1));
          expect(after).toEqual(moved);
          expect(next.at).toBe(below);
        } else if (kind === 'picture') {
          const others = (all: Cinematic) => {
            const { shots, ...rest } = unnamed(all);
            return [rest, shots.map(({ start }) => start)];
          };
          expect(others(next.cinematic)).toEqual(others(now));
          expect([...after].sort()).toEqual([...before].sort());
        } else {
          const without = (all: string[], index: number) => all.filter((_, i) => i !== index);
          expect(without(after, next.at!)).toEqual(without(before, at));
          // On a heading it goes under the first picture of that chapter.
          const target = entries(now)[below]!.kind === 'chapter' ? below + 1 : below;
          expect(next.at).toBe(target < at ? target + 1 : target);
        }
        expect(next.at).not.toBe(at);
        now = next.cinematic;
      } else if (action === 2) {
        const next = remove(now, at);
        if (!next) continue;
        const left = before.filter((_, index) => index !== at);
        if (kind !== 'chapter') expect(script(next.cinematic)).toEqual(left);
        now = next.cinematic;
      } else {
        const next = done(setText(now, at, `changed ${turn} ` + 'word '.repeat(pick(12))));
        expect(next.at).toBe(at);
        now = next.cinematic;
      }
      expectSound(now);
    }
  });

  it.each([1, 2, 3, 4])('keep music and ambience going on without a break (%i)', (seed) => {
    const roll = dice(seed);
    const pick = (count: number) => Math.floor(roll() * count);
    let now = sampleCinematic;
    const going = { music: 0, ambience: 0 };
    for (let turn = 0; turn < 600; turn++) {
      const all = entries(now);
      const at = pick(all.length);
      const songs = all.flatMap(({ kind }, index) => (isLong({ kind }) ? [index] : []));
      const song = songs[pick(songs.length)] ?? at;
      const next = [
        () => setContinues(now, song, pick(3) > 0),
        () => add(now, at, kinds[pick(kinds.length)]!),
        () => moveTo(now, roll() < 0.5 ? song : at, pick(all.length)),
        () => remove(now, at),
      ][pick(4)]!();
      if (!next) continue;
      now = next.cinematic;
      expectSound(now);
      for (const kind of ['music', 'ambience'] as const) {
        now[kind].forEach((clip, index) => {
          if (!clip.continues) return;
          going[kind] += 1;
          const before = now[kind][index - 1]!;
          expect(clip.name).toBe(before.name);
          expect(before.start + before.duration).toBeCloseTo(clip.start);
        });
      }
      expect(putTogether(now, takeApart(now).board).cinematic).toEqual(now);
    }
    expect(going.music).toBeGreaterThan(20);
    expect(going.ambience).toBeGreaterThan(20);
  });
});
