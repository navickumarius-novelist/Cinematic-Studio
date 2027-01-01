import { describe, expect, it } from 'vitest';

import { isCinematic } from '../data/check';
import { type Cinematic, NO_PICTURE, newCinematic } from '../data/cinematic';
import { sampleCinematic } from '../data/sample';
import { removeShot } from '../editor/shots';
import { add, setSpeaker, setText, startScript } from '../script/edit';
import { type RowChanges, type Removals, type ShotChanges, changeRows, changeShots, removeParts } from './change';
import { Refused, checkShape } from './shape';
import { type Story, chaptersShape, fromStory, toStory, withRefs } from './story';

const ferry: Story = {
  name: 'The Ferry',
  description: 'Two strangers wait for a ferry.',
  chapters: [
    {
      title: 'The pier',
      shots: [
        {
          title: 'Fog',
          description: 'A wooden pier in thick fog.',
          rows: [
            { kind: 'music', text: 'Slow strings' },
            { kind: 'ambience', text: 'Water' },
            { kind: 'line', text: 'Nobody had seen the ferry since spring.' },
          ],
        },
        {
          description: 'Ada sits on a suitcase.',
          length: 9,
          rows: [
            { kind: 'line', speaker: 'Ada', text: 'Ar jis dar plauks?' },
            { kind: 'pause', text: 'She looks at her watch.' },
            { kind: 'line', speaker: 'Jonas', text: 'It always comes.' },
          ],
        },
      ],
    },
    {
      title: 'The ferry',
      shots: [
        { rows: [{ kind: 'music', continues: true }, { kind: 'effect', text: 'Horn' }] },
        { title: 'On board', note: 'Warm light', rows: [{ kind: 'line', speaker: 'Ada', text: 'You were right.' }] },
      ],
    },
  ],
};
const made = fromStory(ferry);

/** One line for each thing, such as "s2.1 Ada: Ar jis dar plauks?". */
const told = (cinematic: Cinematic, named = true) =>
  toStory(withRefs(cinematic)).flatMap(({ chapter, title, shots }) => [
    `${named ? `${chapter} ` : ''}# ${title}`,
    ...shots.flatMap((shot) => [
      `${named ? `${shot.shot} ` : ''}[${shot.title ?? ''}]`,
      ...shot.rows.map(
        ({ row, speaker, text, continues, kind }) =>
          `${named ? `${row} ` : ''}${speaker ?? kind}: ${text}${continues ? ' (goes on)' : ''}`,
      ),
    ]),
  ]);
const words = (cinematic: Cinematic) => told(cinematic, false);

const sound = (cinematic: Cinematic) => {
  expect(isCinematic(cinematic)).toBe(true);
  expect(JSON.stringify(cinematic)).not.toContain('"ref"');
  let end = 0;
  for (const { start, duration } of cinematic.shots) {
    expect(start).toBeCloseTo(end, 5);
    end = start + duration;
  }
  const { chapters, lines, effects, pauses = [], music, ambience } = cinematic;
  for (const { duration } of [...chapters, ...cinematic.shots, ...lines, ...effects, ...pauses, ...music, ...ambience]) {
    expect(duration).toBeGreaterThan(0);
  }
  for (const track of [chapters, music, ambience]) {
    track.slice(1).forEach(({ start }, index) => {
      const before = track[index]!;
      expect(start).toBeGreaterThanOrEqual(before.start + before.duration - 0.005);
    });
  }
  for (const { start, shot: key } of [...lines, ...effects, ...pauses]) {
    const shot = cinematic.shots.find((one) => one.key === key)!;
    expect(start).toBeGreaterThanOrEqual(shot.start);
  }
  return cinematic;
};
const rows = (changes: RowChanges, from = made) => sound(changeRows(from, changes));
const shots = (changes: ShotChanges, from = made) => sound(changeShots(from, changes));
const removed = (parts: Removals, from = made) => sound(removeParts(from, parts));

describe('a story from outside', () => {
  it('becomes a cinematic, and reads back the same', () => {
    sound(made);
    expect(made).toMatchObject({ name: 'The Ferry', description: 'Two strangers wait for a ferry.' });
    expect(made.shots.map(({ id, key }) => `${id} ${key}`)).toEqual(['01A 1', '01B 2', '02A 3', '02B 4']);
    expect(told(made)).toEqual([
      'c1 # The pier',
      's1 [Fog]',
      's1.1 music: Slow strings',
      's1.2 ambience: Water',
      's1.3 Narrator: Nobody had seen the ferry since spring.',
      's2 []',
      's2.1 Ada: Ar jis dar plauks?',
      's2.2 pause: She looks at her watch.',
      's2.3 Jonas: It always comes.',
      'c2 # The ferry',
      's3 []',
      's3.1 music: Slow strings (goes on)',
      's3.2 effect: Horn',
      's4 [On board]',
      's4.1 Ada: You were right.',
    ]);
    expect(made.shots[3]).toMatchObject({ title: 'On board', note: 'Warm light' });
  });

  it('gives every shot the time its words need, and at least the length it asks for', () => {
    expect(made.shots[1]!.duration).toBeGreaterThanOrEqual(9);
    expect(made.shots[2]!.duration).toBe(4);
    for (const line of made.lines) {
      const shot = made.shots.find(({ key }) => key === line.shot)!;
      expect(line.start + line.duration).toBeLessThanOrEqual(shot.start + shot.duration);
    }
    const asked = fromStory({ name: 'A', chapters: [{ title: '', shots: [{ length: 12.34 }, { length: 2, rows: [] }] }] });
    expect(asked.shots.map(({ duration }) => duration)).toEqual([12.3, 2]);
  });

  it('is the same as when it is written row by row on the phone', () => {
    let now = startScript(newCinematic('A', ''));
    const write = (text: string, speaker: string) => {
      now = setSpeaker(now.cinematic, now.at!, speaker)!;
      now = setText(now.cinematic, now.at!, text)!;
    };
    write('The first words.', 'Ada');
    now = add(now.cinematic, now.at!, 'line')!;
    write('An answer that is a little longer.', 'Jonas');
    now = add(now.cinematic, now.at!, 'picture')!;
    now = add(now.cinematic, now.at!, 'line')!;
    write('The end.', 'Ada');
    const atOnce = fromStory({
      name: 'A',
      chapters: [
        {
          title: '',
          shots: [
            {
              rows: [
                { kind: 'line', speaker: 'Ada', text: 'The first words.' },
                { kind: 'line', speaker: 'Jonas', text: 'An answer that is a little longer.' },
              ],
            },
            { rows: [{ kind: 'line', speaker: 'Ada', text: 'The end.' }] },
          ],
        },
      ],
    });
    expect(JSON.parse(JSON.stringify(atOnce))).toEqual(JSON.parse(JSON.stringify(now.cinematic)));
  });

  it('may be empty, and can be continued from there', () => {
    const empty = fromStory({ name: ' Just  a name ' });
    expect(empty).toEqual(newCinematic('Just a name', ''));
    expect(told(empty)).toEqual([]);
    expect(words(shots({ add_shots: [{ shots: [{ title: 'One' }] }] }, empty))).toEqual(['# ', '[One]']);
    expect(words(shots({ add_chapters: [{ chapters: [{ title: 'A', shots: [{}] }] }] }, empty))).toEqual(['# A', '[]']);
  });

  it('is refused when a row makes no sense, with the reason', () => {
    const withRow = (row: object) => () =>
      fromStory({ name: 'A', chapters: [{ title: 'A', shots: [{ rows: [row as never] }] }] });
    expect(withRow({ kind: 'line', text: '  ' })).toThrow('needs "text"');
    expect(withRow({ kind: 'effect', text: 'Horn', speaker: 'Ada' })).toThrow('Only a line has a speaker');
    expect(withRow({ kind: 'effect', text: 'Horn', continues: true })).toThrow('Only music and ambience can continue');
    expect(withRow({ kind: 'ambience', text: 'Rain', continues: true })).toThrow('leave "text" out');
    expect(withRow({ kind: 'ambience', continues: true })).toThrow('first music or ambience');
    expect(withRow({ kind: 'music', continues: true })).toThrow('first music');
    expect(withRow({ kind: 'music', text: 'Other', continues: true })).toThrow('leave "text" out');
    expect(withRow({ kind: 'pause' })).not.toThrow();
  });

  it('is refused when it is far too much', () => {
    const many = Array.from({ length: 100 }, () => ({ title: '', shots: Array.from({ length: 6 }, () => ({})) }));
    expect(() => fromStory({ name: 'A', chapters: many })).toThrow('Too much for one call');
    const long = Array.from({ length: 200 }, () => ({ length: 600, rows: [] }));
    expect(() => fromStory({ name: 'A', chapters: [{ title: '', shots: long }] })).toThrow('24 hours');
    // Also when it comes in parts.
    const shots200 = { shots: Array.from({ length: 200 }, () => ({})) };
    expect(() => shots({ add_shots: [shots200, shots200, shots200] })).toThrow('Too much for one call');
    const rows200 = { after: 's1', rows: Array.from({ length: 200 }, () => ({ kind: 'pause' as const })) };
    expect(() => rows({ add: Array(6).fill(rows200) })).toThrow('Too much for one call');
  });
});

it('a cinematic can only grow so far, but a large one can still be cut', () => {
  const some = { shots: Array.from({ length: 200 }, () => ({})) };
  let large = made;
  for (let times = 0; times < 2; times += 1) large = shots({ add_shots: [some] }, large);
  expect(() => shots({ add_shots: [some] }, large)).toThrow('too large');
  const extra = Array.from({ length: 300 }, (_, index) => ({ ...large.shots.at(-1)!, key: `x${index}`, start: large.duration + index * 4 }));
  const huge = { ...large, shots: [...large.shots, ...extra], duration: large.duration + 1200 };
  expect(removed({ shots: ['s1'] }, huge).shots).toHaveLength(huge.shots.length - 1);
});

describe('the shape of what is sent', () => {
  const problem = (chapters: unknown) => {
    try {
      checkShape(chapters, chaptersShape, 'chapters');
    } catch (error) {
      if (error instanceof Refused) return error.message;
      throw error;
    }
    return undefined;
  };
  const withShot = (shot: unknown) => problem([{ title: 'A', shots: [shot] }]);

  it('lets a good story through', () => {
    expect(problem(ferry.chapters)).toBeUndefined();
  });

  it('says what is wrong and where', () => {
    expect(problem('a story')).toBe('chapters must be of type array.');
    expect(problem([])).toBe('chapters needs at least 1.');
    expect(problem([{ title: 'A' }])).toBe('chapters[0] needs "shots".');
    expect(withShot(null)).toBe('chapters[0].shots[0] must be of type object.');
    expect(withShot({ titel: 'A' })).toMatch('unknown field "titel"');
    expect(withShot(JSON.parse('{"__proto__": {}}'))).toMatch('unknown field "__proto__"');
    expect(withShot({ constructor: 1 })).toMatch('unknown field "constructor"');
    expect(withShot({ title: 'x'.repeat(201) })).toMatch('is too long');
    expect(withShot({ length: 0 })).toMatch('at least 0.5');
    expect(withShot({ length: 1e9 })).toMatch('at most 600');
    expect(withShot({ length: '5' })).toMatch('must be of type number');
    expect(withShot({ rows: [{ kind: 'picture' }] })).toMatch('must be one of');
    expect(withShot({ rows: [{ kind: 'line', speaker: ' ' }] })).toMatch('must not be empty');
    expect(withShot({ rows: Array(201).fill({ kind: 'pause' }) })).toMatch('has too many');
  });
});

describe('cinematics from before', () => {
  it('get names that stay the same until they are changed', () => {
    const old: Cinematic = { ...sampleCinematic, shots: sampleCinematic.shots.map((shot) => ({ ...shot, key: undefined })) };
    expect(told(old)).toEqual(told(old));
    expect(told(old)).toEqual(told(sampleCinematic));
    expect(told(rows({ change: [{ row: 's1.3', text: 'New words.' }] }, old))[4]).toBe('s1.3 Narrator: New words.');
  });

  it('can be read and changed when rows stand before the first shot, or a chapter has none', () => {
    const shot = { id: '01A', start: 5, duration: 5, palette: NO_PICTURE };
    const odd: Cinematic = {
      ...newCinematic('Odd', ''),
      duration: 12,
      chapters: [
        { title: 'One', start: 5, duration: 5 },
        { title: 'Two', start: 10, duration: 2 },
      ],
      shots: [shot],
      lines: [{ start: 1, duration: 2, speaker: 'Ada', text: 'Early.' }],
    };
    expect(words(odd)).toEqual(['# ', '[]', 'Ada: Early.', '# One', '[]', '# Two', '[]']);
    const changed = shots({ add_shots: [{ after: 'c3', shots: [{ title: 'New' }] }] }, odd);
    expect(words(changed)).toEqual(['# ', '[]', 'Ada: Early.', '# One', '[]', '# Two', '[New]', '[]']);
  });

  it('do not change from being read', () => {
    const before = JSON.stringify(sampleCinematic);
    told(sampleCinematic);
    rows({ change: [{ row: 's1.3', text: 'New words.' }] }, sampleCinematic);
    expect(JSON.stringify(sampleCinematic)).toBe(before);
  });
});

describe('changing rows', () => {
  it('changes words, speakers and sounds', () => {
    const changed = rows({
      change: [
        { row: 's2.1', text: 'Is it late?', speaker: 'Jonas' },
        { row: 's2.2', text: '' },
        { row: 's1.1', text: 'Piano' },
        { row: 's3.2', text: 'Bell' },
      ],
    });
    expect(words(changed)).toEqual([
      '# The pier',
      '[Fog]',
      'music: Piano',
      'ambience: Water',
      'Narrator: Nobody had seen the ferry since spring.',
      '[]',
      'Jonas: Is it late?',
      'pause: ',
      'Jonas: It always comes.',
      '# The ferry',
      '[]',
      'music: Piano (goes on)',
      'effect: Bell',
      '[On board]',
      'Ada: You were right.',
    ]);
  });

  it('starts other music, or lets it go on', () => {
    const other = rows({ change: [{ row: 's3.1', continues: false, text: 'Drums' }] });
    expect(words(other)).toContain('music: Drums');
    expect(words(rows({ change: [{ row: 's3.1', continues: true }] }, other))).toEqual(words(made));
    expect(() => rows({ change: [{ row: 's3.1', text: 'Drums' }] })).toThrow('"continues": false');
    expect(() => rows({ change: [{ row: 's3.1', continues: false }] })).toThrow('needs "text"');
    expect(() => rows({ change: [{ row: 's1.1', continues: true }] })).toThrow('first music');
  });

  it('uses the names as they were read, however much has moved by then', () => {
    const changed = rows({
      change: [{ row: 's3.1', continues: false, text: 'Drums' }],
      move: [
        { row: 's2.3', after: 's1.3' },
        { row: 's2.1', after: 's1.3' },
        { row: 's3.1', after: 's4' },
      ],
      add: [
        { after: 's1.3', rows: [{ kind: 'line', text: 'A' }, { kind: 'line', text: 'B' }] },
        { after: 's1.3', rows: [{ kind: 'line', text: 'C' }] },
        { after: 's2', rows: [{ kind: 'line', text: 'D' }] },
      ],
    });
    expect(words(changed)).toEqual([
      '# The pier',
      '[Fog]',
      'music: Slow strings',
      'ambience: Water',
      'Narrator: Nobody had seen the ferry since spring.',
      'Jonas: It always comes.',
      'Ada: Ar jis dar plauks?',
      'Narrator: A',
      'Narrator: B',
      'Narrator: C',
      '[]',
      'Narrator: D',
      'pause: She looks at her watch.',
      '# The ferry',
      '[]',
      'effect: Horn',
      '[On board]',
      'music: Drums',
      'Ada: You were right.',
    ]);
  });

  it('can swap two rows that are moved after each other', () => {
    const swapped = rows({ move: [{ row: 's2.3', after: 's2.1' }, { row: 's2.1', after: 's2.3' }] });
    expect(words(swapped).slice(6, 9)).toEqual([
      'Jonas: It always comes.',
      'Ada: Ar jis dar plauks?',
      'pause: She looks at her watch.',
    ]);
  });

  it('finds music again that has become the first', () => {
    const away = { row: 's1.1', after: 's4.1' };
    expect(words(rows({ move: [away, { row: 's3.1', after: 's4' }] })).slice(-4)).toEqual([
      '[On board]',
      'music: Slow strings',
      'Ada: You were right.',
      'music: Slow strings',
    ]);
    const added = rows({ move: [away], add: [{ after: 's3.1', rows: [{ kind: 'pause', text: 'P' }] }] });
    expect(words(added)).toContain('pause: P');
  });

  it('leaves everything when a row already stands there', () => {
    expect(rows({ move: [{ row: 's2.2', after: 's2.1' }] })).toEqual(made);
  });

  it('refuses names that are not there, and rows that cannot be', () => {
    expect(() => rows({ change: [{ row: 's9.1', text: 'A' }] })).toThrow('no row "s9.1"');
    expect(() => rows({ change: [{ row: 's1', text: 'A' }] })).toThrow('no row "s1"');
    expect(() => rows({ move: [{ row: 's1.1', after: 'c1' }] })).toThrow('no row or shot "c1"');
    expect(() => rows({ move: [{ row: 's1.1', after: 's1.1' }] })).toThrow('after itself');
    expect(() => rows({ change: [{ row: 's2.1', text: ' ' }] })).toThrow('needs "text"');
    expect(() => rows({ change: [{ row: 's2.2', speaker: 'Ada' }] })).toThrow('Only a line');
    expect(() => rows({ add: [{ after: 's1', rows: [{ kind: 'music', continues: true }] }] })).toThrow('first music');
  });
});

describe('ambience that goes on', () => {
  const ambience = (text: string) => ({ kind: 'ambience' as const, text });
  const story = fromStory({
    name: 'A',
    chapters: [
      { title: 'One', shots: [{ rows: [ambience('Rain')] }, {}] },
      { title: 'Two', shots: [{}, { rows: [{ kind: 'ambience', continues: true }] }] },
    ],
  });
  const heard = (cinematic: Cinematic) => told(cinematic).filter((line) => line.includes('ambience'));

  it('is written and read like music, without a gap', () => {
    expect(heard(story)).toEqual(['s1.1 ambience: Rain', 's4.1 ambience: Rain (goes on)']);
    expect(story.ambience.map(({ start, duration }) => [start, duration])).toEqual([[0, 12], [12, 4]]);
  });

  it('can become another one, and go on again', () => {
    const other = changeRows(story, { change: [{ row: 's4.1', continues: false, text: 'Wind' }] });
    expect(heard(other)).toEqual(['s1.1 ambience: Rain', 's4.1 ambience: Wind']);
    expect(heard(changeRows(other, { change: [{ row: 's4.1', continues: true }] }))).toEqual(heard(story));
    expect(() => changeRows(story, { change: [{ row: 's4.1', text: 'Wind' }] })).toThrow('"continues": false');
    expect(() => changeRows(story, { change: [{ row: 's1.1', continues: true }] })).toThrow('first music or ambience');
  });

  it('follows its shot, and becomes the first when none is left before it', () => {
    const longer = changeShots(story, { change_shots: [{ shot: 's1', length: 20 }] });
    expect(heard(longer)).toEqual(heard(story));
    expect(longer.ambience.map(({ start, duration }) => [start, duration])).toEqual([[0, 28], [28, 4]]);
    expect(heard(changeRows(story, { change: [{ row: 's1.1', text: 'Sea' }] }))).toEqual([
      's1.1 ambience: Sea', 's4.1 ambience: Sea (goes on)',
    ]);
    expect(heard(removeParts(story, { shots: ['s1', 's2', 's3'] }))).toEqual(['s4.1 ambience: Rain']);
  });
});

describe('several changes in one call', () => {
  const pauses = (...names: string[]) => names.map((text) => ({ kind: 'pause' as const, text }));
  const story = fromStory({
    name: 'A',
    chapters: [{ title: '', shots: [{ title: '1', rows: pauses('a', 'b', 'c', 'd') }, { title: '2' }, { title: '3' }, { title: '4' }] }],
  });
  const names = (changes: RowChanges) =>
    told(changeRows(story, changes)).filter((line) => line.includes('pause')).map((line) => line.at(-1)).join('');

  it('puts a row right below one that was itself moved', () => {
    const move = [{ row: 's1.3', after: 's1.1' }, { row: 's1.4', after: 's1.1' }];
    expect(names({ move })).toBe('acdb');
    expect(names({ move, add: [{ after: 's1.3', rows: pauses('e') }] })).toBe('acedb');
    expect(names({ move, add: [{ after: 's1.1', rows: pauses('e') }] })).toBe('acdeb');
  });

  it('leaves behind what was put after a row that moves again', () => {
    const move = [{ row: 's1.4', after: 's1.1' }, { row: 's1.3', after: 's1.4' }, { row: 's1.4', after: 's1.2' }];
    expect(names({ move })).toBe('acbd');
  });

  it('does the same for shots', () => {
    const move_shots = [{ shot: 's3', after: 's1' }, { shot: 's4', after: 's1' }];
    const changed = changeShots(story, { move_shots, add_shots: [{ after: 's3', shots: [{ title: '5' }] }] });
    expect(changed.shots.map(({ title }) => title).join('')).toBe('13542');
  });
});

describe('changing shots and chapters', () => {
  it('describes shots and sets their length', () => {
    const changed = shots({
      change_chapters: [{ chapter: 'c2', title: 'Crossing' }],
      change_shots: [
        { shot: 's1', title: '', description: 'A pier at night.', length: 12 },
        { shot: 's4', note: 'Cold light' },
      ],
    });
    expect(changed.chapters.map(({ title }) => title)).toEqual(['The pier', 'Crossing']);
    expect(changed.shots[0]).toMatchObject({ description: 'A pier at night.', duration: 12 });
    expect(changed.shots[0]!.title).toBeUndefined();
    expect(changed.shots[3]).toMatchObject({ title: 'On board', note: 'Cold light' });
  });

  it('moves, adds and splits in one go, by the names that were read', () => {
    const changed = shots({
      split_chapters: [{ shot: 's2', title: 'Waiting' }],
      move_chapters: [{ chapter: 'c2', after: 'start' }],
      move_shots: [{ shot: 's4', after: 'c2' }],
      add_shots: [
        { after: 's4', shots: [{ title: 'X' }] },
        { after: 'c1', shots: [{ title: 'Y', rows: [{ kind: 'line', text: 'Y speaks.' }] }] },
      ],
      add_chapters: [
        { after: 'c2', chapters: [{ title: 'P', shots: [{}] }, { title: 'Q', shots: [{}] }] },
        { after: 'c2', chapters: [{ title: 'R', shots: [{}] }] },
        { chapters: [{ title: 'Last', shots: [{}] }] },
        { after: 'start', chapters: [{ title: 'Zero', shots: [{}] }] },
      ],
    });
    expect(words(changed).filter((line) => /^[#[]|Y speaks/.test(line))).toEqual([
      '# The ferry',
      '[On board]',
      '[X]',
      '[]',
      '# P',
      '[]',
      '# Q',
      '[]',
      '# R',
      '[]',
      '# Zero',
      '[]',
      '# The pier',
      '[Y]',
      'Narrator: Y speaks.',
      '[Fog]',
      '# Waiting',
      '[]',
      '# Last',
      '[]',
    ]);
  });

  const sounds = (cinematic: Cinematic) =>
    told(cinematic).filter((line) => /^c|music|ambience/.test(line)).join(' | ');

  it('keeps music and ambience under their shot, whatever happens to the shots before', () => {
    const before = 'c1 # The pier | s1.1 music: Slow strings | s1.2 ambience: Water | c2 # The ferry | s3.1 music: Slow strings (goes on)';
    expect(sounds(made)).toBe(before);
    for (const length of [1, 9, 60]) {
      const changed = shots({ change_shots: [{ shot: 's1', length }, { shot: 's2', length }] });
      expect(sounds(changed)).toBe(before);
      expect(changed.ambience[0]!.duration).toBeCloseTo(changed.chapters[1]!.start, 5);
    }
    expect(sounds(shots({ move_shots: [{ shot: 's2', after: 'c1' }] }))).toBe(before);
    expect(sounds(removed({ shots: ['s2'] }))).toBe(before);
  });

  it('moves music with its shot and its chapter', () => {
    expect(sounds(shots({ move_shots: [{ shot: 's1', after: 's4' }] }))).toBe(
      'c1 # The pier | c2 # The ferry | s3.1 music: Slow strings | s1.1 music: Slow strings | s1.2 ambience: Water',
    );
    const moved = shots({ move_chapters: [{ chapter: 'c2', after: 'start' }] });
    expect(sounds(moved)).toBe(
      'c1 # The ferry | s3.1 music: Slow strings | c2 # The pier | s1.1 music: Slow strings | s1.2 ambience: Water',
    );
    expect(moved.ambience[0]!.start + moved.ambience[0]!.duration).toBeCloseTo(moved.duration, 5);
  });

  it('lets sounds play to the end of their chapter, whichever shot is the last there by now', () => {
    const sound = (text: string) => [{ kind: 'music' as const, text }, { kind: 'ambience' as const, text }];
    const story = fromStory({
      name: 'A',
      chapters: [
        { title: 'One', shots: [{ rows: sound('A') }] },
        { title: 'Two', shots: [{ rows: sound('B') }, {}] },
        { title: 'Three', shots: [{}] },
      ],
    });
    const spans = (cinematic: Cinematic) =>
      [cinematic.music, cinematic.ambience].map((track) => track.map((one) => [one.name, one.start, one.start + one.duration]));
    const both = (...track: unknown[]) => [track, track];
    const move = (shot: string, after: string) => spans(shots({ move_shots: [{ shot, after }] }, story));
    // Another shot is the last, one came in, one went out, and only the border moved.
    expect(move('s2', 's3')).toEqual(both(['A', 0, 4], ['B', 8, 12]));
    expect(move('s4', 's2')).toEqual(both(['A', 0, 4], ['B', 4, 16]));
    expect(move('s3', 's4')).toEqual(both(['A', 0, 4], ['B', 4, 8]));
    expect(move('s4', 's3')).toEqual(both(['A', 0, 4], ['B', 4, 16]));
    expect(move('s1', 's3')).toEqual(both(['B', 0, 8], ['A', 8, 12]));
  });

  it('keeps several sounds under a shot that gets very short', () => {
    const rows = ['A', 'B', 'C'].map((text) => ({ kind: 'music' as const, text }));
    const next = { rows: [{ kind: 'music' as const, text: 'D' }] };
    const story = fromStory({ name: 'A', chapters: [{ title: '', shots: [{ length: 9, rows }, next] }] });
    for (const length of [0.5, 1, 2, 3]) {
      for (const from of [story, removed({ shots: ['s2'] }, story)]) {
        const short = shots({ change_shots: [{ shot: 's1', length }] }, from);
        expect(short.shots[0]!.duration).toBe(length);
        for (const { start } of short.music.slice(0, 3)) expect(start).toBeLessThan(length);
        expect(told(short).filter((line) => line.startsWith('s1.'))).toEqual([
          's1.1 music: A', 's1.2 music: B', 's1.3 music: C',
        ]);
      }
    }
  });

  it('keeps late music heard when the last shot gets shorter', () => {
    const rows = [
      { kind: 'line' as const, text: 'The harbour had been quiet.' },
      { kind: 'music' as const, text: 'M' },
    ];
    const story = fromStory({ name: 'A', chapters: [{ title: '', shots: [{ rows }] }] });
    expect(story.music[0]!.start).toBeGreaterThan(2);
    const change_shots = [{ shot: 's1', length: 2 }];
    expect(shots({ change_shots }, story).music[0]!.start).toBeLessThan(2);
    const longer = shots({ change_shots, add_shots: [{ shots: [{}] }] }, story);
    expect(longer.music[0]!.start).toBeLessThan(2);
    expect(told(longer)).toContain('s1.2 music: M');
  });

  it('takes along music left behind after the last shot', () => {
    const late = removeShot(fromStory({
      name: 'A',
      chapters: [{ title: '', shots: [{}, {}, {}, { rows: [{ kind: 'music', text: 'M' }] }] }],
    }), '4')!.cinematic;
    expect(told(late)).toContain('s3.1 music: M');
    expect(told(shots({ move_shots: [{ shot: 's3', after: 's1' }] }, late))).toContain('s3.1 music: M');
  });

  it('lets music play on when a chapter is split under it', () => {
    const split = shots({ split_chapters: [{ shot: 's2', title: 'Waiting' }], change_shots: [{ shot: 's2', length: 30 }] });
    expect(split.ambience[0]!.duration).toBeCloseTo(split.chapters[2]!.start, 5);
  });

  it('does not touch the sounds when only words change', () => {
    const odd = { ...made, music: made.music.map((clip) => ({ ...clip, duration: 1.5 })) };
    expect(shots({ change_shots: [{ shot: 's2', title: 'A' }] }, odd).music).toEqual(odd.music);
  });

  it('keeps the name of a shot when it moves', () => {
    const moved = shots({ move_shots: [{ shot: 's1', after: 's4' }] });
    expect(told(moved)).toContain('s1 [Fog]');
    expect(moved.shots.map(({ key }) => key)).toEqual(['2', '3', '4', '1']);
  });

  it('lets music that played to the end of a chapter do so after a shot was added there', () => {
    const changed = shots({ add_shots: [{ after: 's2', shots: [{ length: 5 }] }] });
    const [first] = changed.ambience;
    expect(first!.start + first!.duration).toBeCloseTo(changed.chapters[1]!.start, 5);
  });

  it('refuses what is not there or cannot be', () => {
    expect(() => shots({ change_shots: [{ shot: 's9', title: 'A' }] })).toThrow('no shot "s9"');
    expect(() => shots({ change_chapters: [{ chapter: 'c9', title: 'A' }] })).toThrow('no chapter "c9"');
    expect(() => shots({ split_chapters: [{ shot: 's3', title: 'A' }] })).toThrow('already begins');
    expect(() => shots({ add_shots: [{ after: 's1.1', shots: [{}] }] })).toThrow('no shot "s1.1"');
    expect(() => shots({ move_chapters: [{ chapter: 'c1', after: 'c1' }] })).toThrow('after itself');
  });
});

describe('removing', () => {
  it('removes rows, also music that others go on from', () => {
    expect(words(removed({ rows: ['s1.1', 's3.1', 's2.2', 's2.2'] }))).toEqual([
      '# The pier',
      '[Fog]',
      'ambience: Water',
      'Narrator: Nobody had seen the ferry since spring.',
      '[]',
      'Ada: Ar jis dar plauks?',
      'Jonas: It always comes.',
      '# The ferry',
      '[]',
      'effect: Horn',
      '[On board]',
      'Ada: You were right.',
    ]);
  });

  it('takes music away with the last shot it played over, and not before', () => {
    const heard = (cinematic: Cinematic) => told(cinematic).filter((line) => /music|ambience/.test(line));
    expect(heard(removed({ shots: ['s1'] }))).toEqual([
      's2.1 music: Slow strings', 's2.2 ambience: Water', 's3.1 music: Slow strings (goes on)',
    ]);
    expect(heard(removed({ shots: ['s1', 's2'] }))).toEqual(['s3.1 music: Slow strings']);
    expect(heard(removed({ shots: ['s1', 's2', 's3'] }))).toEqual(['s4.1 music: Slow strings']);
    expect(heard(removed({ shots: ['s3', 's4'] }))).toEqual(['s1.1 music: Slow strings', 's1.2 ambience: Water']);
  });

  it('removes a chapter and keeps its shots, unless they are named too', () => {
    expect(words(removed({ chapters: ['c2'] })).filter((line) => /^[#[]/.test(line))).toEqual([
      '# The pier', '[Fog]', '[]', '[]', '[On board]',
    ]);
    expect(words(removed({ chapters: ['c2'], shots: ['s3', 's4'] })).filter((line) => /^[#[]/.test(line))).toEqual([
      '# The pier', '[Fog]', '[]',
    ]);
  });

  it('can be followed by a new ending, also when music was left behind after the old one', () => {
    const shot = (name: string) => ({ rows: [{ kind: 'line' as const, text: 'Words.' }, { kind: 'music' as const, text: name }] });
    const story = fromStory({ name: 'A', chapters: [{ title: '', shots: [{}, shot('M'), shot('N'), shot('O')] }] });
    for (const gone of [['2', '3', '4'], ['3', '4'], ['4']]) {
      // On the timeline, where music keeps its time.
      const cut = gone.reduce((from, key) => removeShot(from, key)!.cinematic, story);
      for (const after of [undefined, 's1']) {
        for (const added of [{}, { length: 20 }, { rows: [{ kind: 'music' as const, text: 'New' }] }]) {
          const ended = shots({ add_shots: [{ after, shots: [added] }] }, cut);
          expect(ended.music.filter(({ name }) => name !== 'New')).toHaveLength(3);
          shots({ add_chapters: [{ chapters: [{ title: 'B', shots: [added] }] }] }, cut);
        }
      }
    }
    const short = ['s1', 's2', 's3', 's4'].map((one) => ({ shot: one, length: 0.5 }));
    shots({ change_shots: short, add_shots: [{ shots: [{}] }] }, story);
  });

  it('never removes the last shot or the only chapter', () => {
    expect(() => removed({ shots: ['s1', 's2', 's3', 's4'] })).toThrow('last shot');
    expect(() => removed({ chapters: ['c1', 'c2'] })).toThrow('only chapter');
    expect(() => removed({ shots: ['s1.1'] })).toThrow('no shot');
  });
});
