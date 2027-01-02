import type { Chapter, Picture, Shot } from '../data/cinematic';
import { formatDay } from '../lib/time';
import { formatSize } from './upload';

/** "1920 × 1080 · 3.3 MB · 28 Dec" */
export const factsOf = ({ width, height, size, addedAt }: Picture, now: number) =>
  `${width} × ${height} · ${formatSize(size)} · ${formatDay(addedAt, now)}`;

/** What a shot is about, in the words there are. */
export const aboutShot = ({ title, description, note }: Shot, chapter?: Chapter) =>
  title || description || note || chapter?.title || 'Untitled';

/** "01A", "01A and 02C", "01A, 02C and 03B" */
export const listed = (names: readonly string[]) =>
  names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
