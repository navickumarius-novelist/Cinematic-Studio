import { complete } from '../data/belonging';
import { MAX_DESCRIPTION, MAX_NAME, MAX_SECONDS, MAX_SPEAKER, isCinematic } from '../data/check';
import { type Cinematic, isOutdated, nameSounds, newCinematic } from '../data/cinematic';
import { LONGEST_SHOT, SHORTEST_SHOT } from '../editor/shots';
import { pictureOf } from '../pictures/pictures';
import { putTogether, takeApart } from '../script/board';
import { NARRATOR, type NewPicture, type NewRow, writePictures } from '../script/edit';
import { type Entry, goesOn, isLong, listEntries, toScript } from '../script/script';
import { soundOf } from '../sounds/sounds';
import { Refused, type Shape, fields } from './shape';

/**
 * A story in words, as it is written outside the studio: chapters, their shots, and under each shot
 * the rows of the script. How long everything takes follows from the words.
 */
export interface Story {
  name: string;
  description?: string;
  chapters?: StoryChapter[];
}

export interface StoryChapter {
  title: string;
  shots: StoryShot[];
}

export interface StoryShot {
  title?: string;
  description?: string;
  note?: string;
  length?: number;
  rows?: StoryRow[];
}

export interface StoryRow {
  kind: NewRow['kind'];
  text?: string;
  speaker?: string;
  continues?: boolean;
}

const MAX_TEXT = MAX_DESCRIPTION;
/** How much fits into one call, all chapters together. */
const MAX_SHOTS = 300;
const MAX_ROWS = 1000;
/** How far a cinematic can grow from outside. Every change to a larger one would take too long. */
const MOST_SHOTS = 600;
const MOST_ROWS = 3000;

const words = (description: string, maxLength = MAX_TEXT): Shape => ({ type: 'string', maxLength, description });
const needed = (description: string, maxLength = MAX_TEXT): Shape => ({
  ...words(description, maxLength),
  minLength: 1,
});

export const nameShape = needed('Name of the cinematic.', MAX_NAME);
export const summaryShape = words('What the cinematic is about, in a sentence or two.');
export const chapterTitle = words('Title of the chapter. May be empty.', MAX_NAME);
export const shotWords = {
  title: words('Short title of the shot.', MAX_NAME),
  description: words('What the picture shows, in enough detail to draw it later.'),
  note: words('A private note about the shot. Not shown in the cinematic.'),
};
export const shotLength: Shape = {
  type: 'number',
  minimum: SHORTEST_SHOT,
  maximum: LONGEST_SHOT,
  description: 'Length in seconds.',
};
export const rowWords = {
  text: words(
    'line: the spoken words. pause: what happens during the silence. music, ambience, effect: a short name of the sound, such as "Storm theme".',
  ),
  speaker: needed(`Only for a line: who says it. ${NARRATOR} when left out.`, MAX_SPEAKER),
  continues: {
    type: 'boolean',
    description:
      'Only for music and ambience: true when the one before goes on here instead of another one starting. Leave "text" out then.',
  } satisfies Shape,
};

const rowShape = fields(
  {
    kind: {
      type: 'string',
      enum: ['line', 'pause', 'music', 'ambience', 'effect'],
      description:
        'line: spoken words, also shown as a subtitle. pause: a silence on purpose. music and ambience: starts here and plays to the end of the chapter, or until the next one of its kind. effect: a short sound.',
    },
    ...rowWords,
  },
  ['kind'],
);
export const rowsShape: Shape = {
  type: 'array',
  maxItems: 200,
  items: rowShape,
  description: 'Rows of the script, in the order in which they happen.',
};

const shotShape = fields({
  ...shotWords,
  length: {
    ...shotLength,
    description:
      'The least length in seconds. Usually left out: a shot is 4 seconds long, and longer when its words need it.',
  },
  rows: rowsShape,
});
export const shotsShape: Shape = {
  type: 'array',
  minItems: 1,
  maxItems: 200,
  items: shotShape,
  description: 'Shots in order. Each is one picture, with the rows that happen while it is shown.',
};
/** The same without its explanations, for where they have been given already. */
export const briefly = ({ properties, items, ...shape }: Shape): Shape => {
  const brief: Shape = { ...shape };
  delete brief.description;
  if (items) brief.items = briefly(items);
  if (properties) {
    brief.properties = Object.fromEntries(Object.entries(properties).map(([name, one]) => [name, briefly(one)]));
  }
  return brief;
};
export const chaptersShape: Shape = {
  type: 'array',
  minItems: 1,
  maxItems: 100,
  items: fields({ title: chapterTitle, shots: shotsShape }, ['title', 'shots']),
  description: 'Chapters in order.',
};

export const oneLine = (text: string) => text.trim().replace(/\s+/g, ' ');

/** Checks that the fields fit the kind of row, which a shape alone cannot say. */
export function toRow({ kind, text, speaker, continues }: StoryRow): NewRow {
  if (speaker !== undefined && kind !== 'line') throw new Refused(`Only a line has a speaker, not a row of kind "${kind}".`);
  if (continues !== undefined && !isLong({ kind })) throw new Refused(`Only music and ambience can continue, not a row of kind "${kind}".`);
  if (continues) {
    if (text?.trim()) throw new Refused(`A row of ${kind} that continues has the name of the one before it: leave "text" out, or send "continues": false.`);
    return { kind, text: '', continues };
  }
  const spoken = kind === 'line' || kind === 'pause';
  const said = spoken ? (text ?? '').trim() : oneLine(text ?? '');
  if (!said && kind !== 'pause') throw new Refused(`A row of kind "${kind}" needs "text".`);
  return { kind, text: said, ...(kind === 'line' && { speaker: speaker === undefined ? NARRATOR : oneLine(speaker) }) };
}

const unlessEmpty = (text: string | undefined) => text || undefined;

export const toPictures = (shots: readonly StoryShot[], chapter?: string): NewPicture[] =>
  shots.map(({ title, description, note, length, rows = [] }, index) => ({
    ...(index === 0 && chapter !== undefined && { chapter: oneLine(chapter) }),
    title: unlessEmpty(oneLine(title ?? '')),
    description: unlessEmpty(description?.trim()),
    note: unlessEmpty(note?.trim()),
    length: length === undefined ? undefined : Math.round(length * 10) / 10,
    rows: rows.map(toRow),
  }));

/** Refuses more than fits into one call, counted over everything that it adds. */
export function checkAmount(shots: readonly StoryShot[], rows: readonly StoryRow[] = []) {
  const count = shots.reduce((sum, shot) => sum + (shot.rows?.length ?? 0), rows.length);
  if (shots.length > MAX_SHOTS || count > MAX_ROWS) {
    throw new Refused(
      `Too much for one call: at most ${MAX_SHOTS} shots and ${MAX_ROWS} rows. Send the rest in further calls.`,
    );
  }
}

const rowCount = ({ lines, pauses = [], music, ambience, effects }: Cinematic) =>
  lines.length + pauses.length + music.length + ambience.length + effects.length;

/** Refuses to let a cinematic grow too large. One that already is can still be changed and cut. */
export function checkGrowth(before: Cinematic, after: Cinematic) {
  const shots = after.shots.length > Math.max(MOST_SHOTS, before.shots.length);
  if (shots || rowCount(after) > Math.max(MOST_ROWS, rowCount(before))) {
    throw new Refused(
      `The cinematic would be too large: at most ${MOST_SHOTS} shots and ${MOST_ROWS} rows. Split the story into several cinematics.`,
    );
  }
}

/** Adds pictures to a cinematic, as `writePictures` does, and says why when it cannot. */
export function addPictures(cinematic: Cinematic, place: number, pictures: NewPicture[], first = false): Cinematic {
  const written = writePictures(cinematic, place, pictures, first);
  if (!written) throw new Refused(NOTHING_BEFORE);
  return written;
}

export const NOTHING_BEFORE = 'The first music or ambience of a cinematic cannot continue, because none plays before it.';

/** What is about to be saved has to pass the same check as everything else that is. */
export function checked(cinematic: Cinematic): Cinematic {
  if (cinematic.duration > MAX_SECONDS) throw new Refused('The cinematic would be longer than 24 hours.');
  if (!isCinematic(cinematic)) throw new Refused('The cinematic would not be valid after this change. Try it in smaller steps.');
  return cinematic;
}

/** Makes a new cinematic out of a story whose shape has been checked. */
export function fromStory({ name, description = '', chapters = [] }: Story): Cinematic {
  const empty = newCinematic(oneLine(name), description.trim());
  if (chapters.length === 0) return checked(empty);
  checkAmount(chapters.flatMap(({ shots }) => shots));
  const pictures = chapters.flatMap(({ title, shots }) => toPictures(shots, title));
  return checked(addPictures(empty, 0, pictures));
}

/** What a thing is called in `toStory`. Put on it while it is being changed, and never saved. */
interface Referred {
  ref?: string;
}
export const refOf = (item: object) => (item as Referred).ref;
/** Writes on the item itself, so only for a cinematic that nobody else holds. */
export const setRef = (item: object, ref: string | undefined) => void ((item as Referred).ref = ref);

export const shotRef = (key: string | undefined) => `s${key}`;
export const entriesOf = (cinematic: Cinematic): Entry[] => listEntries(toScript(cinematic));

const LISTS = ['chapters', 'shots', 'lines', 'pauses', 'music', 'ambience', 'effects'] as const;

/** A copy whose items are all new, each changed by `change`. */
function copy(cinematic: Cinematic, change: (item: object) => void): Cinematic {
  const result = { ...cinematic };
  for (const name of LISTS) {
    const items = cinematic[name]?.map((item) => ({ ...item }));
    items?.forEach(change);
    if (items) Object.assign(result, { [name]: items });
  }
  return result;
}

/**
 * The cinematic with everything in it called by a name. A shot keeps its name for good. Chapters and
 * rows are counted, so their names hold for this version of the cinematic only.
 *
 * Every chapter has a shot here and every row stands under one, as after any change to the script.
 */
export function withRefs(original: Cinematic): Cinematic {
  const isWhole = toScript(original).every(({ chapter, rows }) => chapter && rows[0]?.kind === 'picture');
  const whole = isWhole ? complete(original) : putTogether(original, takeApart(original).board).cinematic;
  const cinematic = copy({ ...whole, music: nameSounds(whole.music), ambience: nameSounds(whole.ambience) }, () => undefined);
  let chapter = 0;
  let row = 0;
  let shot = '';
  for (const entry of entriesOf(cinematic)) {
    if (entry.kind === 'chapter') setRef(entry.item, `c${++chapter}`);
    else if (entry.kind === 'picture') {
      shot = shotRef(entry.item.key);
      row = 0;
      setRef(entry.item, shot);
    } else setRef(entry.item, `${shot}.${++row}`);
  }
  return cinematic;
}

/** The cinematic as it is saved. */
export const withoutRefs = (cinematic: Cinematic) =>
  copy(cinematic, (item) => {
    delete (item as Referred).ref;
  });

export interface ToldRow extends StoryRow {
  row: string;
  /** The name of the sound file it plays. Missing while it has none. */
  sound?: string;
  /** The words or the speaker changed after the voice was made. */
  outdated?: boolean;
}
export interface ToldShot extends Omit<StoryShot, 'rows'> {
  shot: string;
  /** As the studio shows it: "02A". */
  number: string;
  /** The `id` of its picture. Missing while it has none. */
  picture?: string;
  rows: ToldRow[];
}
export interface ToldChapter {
  chapter: string;
  title: string;
  shots: ToldShot[];
}

function tellRow(cinematic: Cinematic, entry: Exclude<Entry, { kind: 'chapter' | 'picture' }>): ToldRow {
  const row = refOf(entry.item) ?? '';
  if (entry.kind === 'pause') return { row, kind: entry.kind, text: entry.item.text };
  const sound = soundOf(cinematic, entry.item)?.name;
  if (entry.kind === 'line') {
    const { speaker, text } = entry.item;
    return { row, kind: entry.kind, speaker, text, ...(sound && { sound }), ...(isOutdated(entry.item) && { outdated: true }) };
  }
  // What goes on is the same sound as the one before it.
  return { row, kind: entry.kind, text: entry.item.name, ...(goesOn(entry) ? { continues: true } : sound && { sound }) };
}

/** A cinematic `withRefs` as a story, in the same words in which a story is sent. */
export function toStory(cinematic: Cinematic): ToldChapter[] {
  const chapters: ToldChapter[] = [];
  for (const entry of entriesOf(cinematic)) {
    if (entry.kind === 'chapter') {
      chapters.push({ chapter: refOf(entry.item) ?? '', title: entry.item.title, shots: [] });
    } else if (entry.kind === 'picture') {
      const { id, title, description, note, duration } = entry.item;
      const picture = pictureOf(cinematic.pictures, entry.item)?.id;
      const shot = { shot: refOf(entry.item) ?? '', number: id, title, description, note, length: duration, picture, rows: [] };
      chapters.at(-1)?.shots.push(shot);
    } else chapters.at(-1)?.shots.at(-1)?.rows.push(tellRow(cinematic, entry));
  }
  return chapters;
}
