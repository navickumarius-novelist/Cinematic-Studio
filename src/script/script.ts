import type { Chapter, Cinematic, Line, Shot, SoundClip } from '../data/cinematic';

export type Row =
  | { kind: 'picture'; item: Shot }
  | { kind: 'music' | 'ambience' | 'effect'; item: SoundClip }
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
  const { chapters, shots, music, ambience, effects, lines } = cinematic;
  const rows: Row[] = [
    ...shots.map((item) => ({ kind: 'picture' as const, item })),
    ...music.map((item) => ({ kind: 'music' as const, item })),
    ...ambience.map((item) => ({ kind: 'ambience' as const, item })),
    ...effects.map((item) => ({ kind: 'effect' as const, item })),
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
