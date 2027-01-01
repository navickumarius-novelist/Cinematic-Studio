import {
  type Chapter,
  type Cinematic,
  type Line,
  type Music,
  type Pause,
  type Shot,
  type SoundClip,
  nameMusic,
} from '../data/cinematic';

export type Row =
  | { kind: 'picture'; item: Shot }
  | { kind: 'music'; item: Music }
  | { kind: 'ambience'; item: SoundClip }
  | { kind: 'effect'; item: SoundClip }
  | { kind: 'pause'; item: Pause }
  | { kind: 'line'; item: Line };

export interface Scene {
  /** Missing for what comes before the first chapter. */
  chapter?: Chapter;
  /** As on the timeline: "03". */
  number?: string;
  rows: Row[];
}

/**
 * The cinematic as a script: everything in the order in which it starts. What starts together goes
 * from the picture, through the sounds, to the words.
 */
export function toScript(cinematic: Cinematic): Scene[] {
  const { chapters, shots, music, ambience, effects, pauses = [], lines } = cinematic;
  const rows: Row[] = [
    ...shots.map((item) => ({ kind: 'picture' as const, item })),
    // A change made by an older version of the app can leave these behind.
    ...nameMusic(music).map((item) => ({ kind: 'music' as const, item })),
    ...ambience.map((item) => ({ kind: 'ambience' as const, item })),
    ...effects.map((item) => ({ kind: 'effect' as const, item })),
    ...pauses.map((item) => ({ kind: 'pause' as const, item })),
    ...lines.map((item) => ({ kind: 'line' as const, item })),
  ].sort((a, b) => a.item.start - b.item.start);

  const scenes: Scene[] = chapters
    .map((chapter, index) => ({
      chapter,
      number: String(index + 1).padStart(2, '0'),
      rows: [] as Row[],
    }))
    .sort((a, b) => a.chapter.start - b.chapter.start);
  const before: Scene = { rows: [] };
  for (const row of rows) {
    const scene = scenes.findLast(({ chapter }) => chapter && chapter.start <= row.item.start);
    (scene ?? before).rows.push(row);
  }
  return before.rows.length > 0 ? [before, ...scenes] : scenes;
}

export type Entry = Row | { kind: 'chapter'; item: Chapter };

/** The same script as one list, each chapter's heading before its rows. A place in it names a row. */
export const listEntries = (scenes: readonly Scene[]): Entry[] =>
  scenes.flatMap(({ chapter, rows }) =>
    chapter ? [{ kind: 'chapter' as const, item: chapter }, ...rows] : rows,
  );

export function wordsOf(entry: Entry): string {
  const { kind, item } = entry;
  if (kind === 'chapter') return item.title;
  if (kind === 'picture') return item.description ?? '';
  return kind === 'line' || kind === 'pause' ? item.text : item.name;
}

/** Whether a row lets the music before it go on. */
export const goesOn = (entry: Entry | undefined) => entry?.kind === 'music' && entry.item.continues === true;
