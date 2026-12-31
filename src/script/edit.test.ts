import { describe, expect, it } from 'vitest';

import { isCinematic } from '../data/check';
import { type Cinematic, newCinematic } from '../data/cinematic';
import { sampleCinematic } from '../data/sample';
import { putTogether, takeApart } from './board';
import {
  type Addable,
  type Edited,
  add,
  move,
  remove,
  setSpeaker,
  setText,
  speakingTime,
  startScript,
} from './edit';
import { type Entry, listEntries, toScript } from './script';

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
  for (const items of [chapters, shots]) {
    let end = 0;
    for (const item of items) {
      expect(item.start).toBeCloseTo(end, 5);
      expect(item.duration).toBeGreaterThan(0);
      end = item.start + item.duration;
    }
    expect(end).toBeCloseTo(duration, 5);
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
    const { cinematic } = done(move(two, find(two, '~Two'), 1));
    expect(ends(cinematic)[0]).toBeCloseTo(cinematic.music[1]!.start);
  });

  it('plays on when the second one is removed', () => {
    const { cinematic } = remove(two, find(two, '~Two'))!;
    expect(ends(cinematic)).toEqual([cinematic.duration]);
  });

  it('ends with the chapter it was moved into', () => {
    const before = write('One', '# Next', '~Theme', 'Two');
    const { cinematic } = done(move(before, find(before, '~Theme'), -1));
    expect(ends(cinematic)[0]).toBeCloseTo(cinematic.chapters[1]!.start);
  });
});

describe('moving', () => {
  it('takes a line past a picture into the next shot, and back', () => {
    const before = write('One', '[Sea]', 'Two');
    const down = done(move(before, find(before, 'One'), 1));
    expect(script(down.cinematic)).toEqual(['# ', '[]', '[Sea]', 'One', 'Two']);
    const up = done(move(down.cinematic, down.at, -1));
    expect(script(up.cinematic)).toEqual(['# ', '[]', 'One', '[Sea]', 'Two']);
    expectSound(up.cinematic);
  });

  it('swaps cues that start together', () => {
    const before = write('~Theme', '=Sea', 'Words');
    const { cinematic } = done(move(before, find(before, '=Sea'), -1));
    expect(script(cinematic).slice(2)).toEqual(['=Sea', '~Theme', 'Words']);
  });

  it('crosses into another chapter', () => {
    const before = write('One', '# Next', 'Two');
    const { cinematic } = done(move(before, find(before, 'Two'), -1));
    expect(script(cinematic)).toEqual(['# ', '[]', 'One', 'Two', '# Next', '[]']);
  });

  it('stops at both ends, and leaves pictures and headings where they are', () => {
    const before = write('One', '[Sea]', 'Two');
    expect(move(before, find(before, 'One'), -1)).toBeUndefined();
    expect(move(before, find(before, 'Two'), 1)).toBeUndefined();
    expect(move(before, find(before, '[Sea]'), 1)).toBeUndefined();
    expect(move(before, 0, 1)).toBeUndefined();
  });

  it('goes past a whole line when the cues are not shown', () => {
    const before = write('One', '!Knock', '[Sea]', '~Theme', 'Two', 'Three');
    const { cinematic, at } = done(move(before, find(before, 'Two'), -1, true));
    const lines = (all: Cinematic) => all.lines.map(({ text }) => text);
    expect(lines(cinematic)).toEqual(['Two', 'One', 'Three']);
    expect(lines(done(move(cinematic, at, 1, true)).cinematic)).toEqual(['One', 'Two', 'Three']);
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
        const next = move(now, at, roll() < 0.5 ? 1 : -1);
        if (!next) continue;
        const without = (all: string[], index: number) => all.filter((_, i) => i !== index);
        expect(without(script(next.cinematic), next.at!)).toEqual(without(before, at));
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
});
