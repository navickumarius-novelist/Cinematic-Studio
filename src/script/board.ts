import { SLACK, complete, lengthWith, round } from '../data/belonging';
import {
  type Chapter,
  type Cinematic,
  type Effect,
  type Line,
  type LongSound,
  NO_PICTURE,
  type Pause,
  type Shot,
  nameSounds,
  soundPieces,
} from '../data/cinematic';
import { type LongKind, isLong, listEntries, toScript } from './script';

/**
 * A cinematic taken apart for editing. Everything is timed from the start of the picture it stands
 * under, so when a picture gets longer, what comes after moves along by itself.
 */
export type Board = Part[];

/** One picture and what stands under it, in the order of the script. */
export interface Part {
  /** Set when a chapter begins with this picture. */
  chapter?: Chapter;
  shot: Shot;
  duration: number;
  rows: BoardRow[];
}

export type BoardRow = {
  start: number;
  duration: number;
  /** How far it already lay over what comes before it. That was made on the timeline, and stays. */
  over?: number;
} & (
  | { kind: 'line'; item: Line }
  | { kind: 'pause'; item: Pause }
  | { kind: 'effect'; item: Effect }
  /** Music and ambience play over several pictures, so where they end is kept as a place too. `most` is the longest they may play. */
  | { kind: LongKind; item: LongSound; end: Place; most?: number }
);

/** A moment inside a part, or its very end when `at` is missing. */
export interface Place {
  part: Part;
  at?: number;
  /** How long after the end of the last picture, for a sound that is longer than all pictures. */
  beyond?: number;
}

/** What is being edited: a row, a picture, or the heading of the chapter that begins with it. */
export type Target =
  | { kind: 'row'; part: Part; row: BoardRow }
  | { kind: 'picture'; part: Part }
  | { kind: 'chapter'; part: Part };

const newChapter = (title: string): Chapter => ({ title, start: 0, duration: 0 });

/** The least that music or ambience plays before another one takes over, in seconds. */
export const SHORTEST_SOUND = 1;

export const newPart = (chapterTitle?: string): Part => ({
  chapter: chapterTitle === undefined ? undefined : newChapter(chapterTitle),
  shot: { id: '', start: 0, duration: 0, palette: NO_PICTURE },
  duration: 0,
  rows: [],
});

type Piece = Pick<LongSound, 'sound' | 'from' | 'duration'>;

/**
 * How long a piece may play when `next` is the other half of a split or its duplicate, because then
 * it was given its end on purpose. Undefined when only the next one cuts it off.
 */
export function givenLength(piece: Piece, next: Piece): number | undefined {
  if (!piece.sound || piece.sound !== next.sound) return undefined;
  const between = round((next.from ?? 0) - (piece.from ?? 0));
  // Up to where the other half begins in the file, also when a shorter script has cut it for now.
  if (between > SLACK) return Math.max(piece.duration, between);
  return Math.abs(between) < SLACK && Math.abs(piece.duration - next.duration) < SLACK ? piece.duration : undefined;
}

/** `targets` is what stands at each place in `listEntries`. */
export function takeApart(cinematic: Cinematic): { board: Board; targets: Target[] } {
  const board: Board = [];
  const targets: Target[] = [];
  let chapter: Chapter | undefined;
  let chapterIndex = -1;
  const begin = (shot: Shot) => {
    const part: Part = { chapter, shot, duration: shot.duration, rows: [] };
    if (chapter) targets[chapterIndex] = { kind: 'chapter', part };
    chapter = undefined;
    board.push(part);
    return part;
  };

  const ends: { row: Extract<BoardRow, { end: Place }>; under: Part; time: number }[] = [];
  listEntries(toScript(cinematic)).forEach((entry, index) => {
    if (entry.kind === 'chapter') {
      // A chapter without a picture gets one, because everything in a script stands under a picture.
      if (chapter) begin({ ...newPart().shot, start: chapter.start });
      chapter = entry.item;
      chapterIndex = index;
      return;
    }
    if (entry.kind === 'picture') {
      const part = begin(entry.item);
      targets[index] = { kind: 'picture', part };
      return;
    }
    const { start } = entry.item;
    const latest = board.at(-1);
    const part = latest && !chapter ? latest : begin({ ...newPart().shot, start: chapter?.start ?? 0 });
    const times = { start: round(start - part.shot.start), duration: entry.item.duration };
    let row: BoardRow;
    if (isLong(entry)) {
      const long = { ...times, ...entry, end: { part } };
      row = long;
      ends.push({ row: long, under: part, time: start + entry.item.duration });
    } else {
      row = { ...times, ...entry };
    }
    part.rows.push(row);
    targets[index] = { kind: 'row', part, row };
  });
  if (chapter) begin({ ...newPart().shot, start: chapter.start, duration: chapter.duration });

  board.forEach((part, index) => {
    const next = board[index + 1];
    if (next) part.duration = round(next.shot.start - part.shot.start);
  });
  for (const { row, under, time } of ends) {
    const part = board.findLast(({ shot }) => shot.start < time - SLACK) ?? board[0]!;
    const inside = round(time - part.shot.start);
    const next = ends.find(
      (other) => other.row.kind === row.kind && Math.abs(other.row.item.start - time) < SLACK,
    );
    // Cut off by the next one of its kind. If that one moves away, it plays on, as a new one would.
    if (next) {
      // One that goes on carried it there. Without that, it ends with its own chapter.
      const goesOn = next.row.item.continues;
      row.end = { part: chapterEnd(board, goesOn ? under : part) };
      if (!goesOn) {
        const pieces = soundPieces(cinematic[row.kind]);
        const piece = pieces.findLast(({ start }) => start <= row.item.start);
        const other = pieces.find(({ start }) => start === next.row.item.start);
        const most = piece && other && givenLength(piece, other);
        // Of a piece that goes on under later pictures, this is only the last part.
        if (most) row.most = round(most - (row.item.start - piece.start));
      }
    } else if (inside < part.duration - SLACK) row.end = { part, at: inside };
    else row.end = { part, beyond: round(inside - part.duration) };
  }
  return { board, targets };
}

/** "A" to "Z", then "AA" and on. */
function letters(index: number): string {
  const rest = Math.floor(index / 26);
  return (rest > 0 ? letters(rest - 1) : '') + String.fromCharCode(65 + (index % 26));
}

/** The number of a shot, such as "02A", from the places of its chapter and of the shot in it. */
export const shotNumber = (chapter: number, shot: number) =>
  String(chapter + 1).padStart(2, '0') + letters(shot);

/** The last picture of the chapter that `part` belongs to. */
export function chapterEnd(board: Board, part: Part): Part {
  const next = board.findIndex(({ chapter }, index) => chapter && index > board.indexOf(part));
  return board.at(next < 0 ? -1 : next - 1)!;
}

/** Turns the board back into a cinematic, and says where in the script `target` is by now. */
export function putTogether(
  cinematic: Cinematic,
  board: Board,
  target?: Target,
): { cinematic: Cinematic; at?: number } {
  const starts = new Map<Part, number>();
  let duration = 0;
  for (const part of board) {
    starts.set(part, duration);
    duration = round(duration + part.duration);
  }

  const chapters: Chapter[] = [];
  const shots: Shot[] = [];
  const lines: Line[] = [];
  const pauses: Pause[] = [];
  const music: LongSound[] = [];
  const ambience: LongSound[] = [];
  const effects: Effect[] = [];
  const lists = { line: lines, pause: pauses, music, ambience, effect: effects };
  let found: object | undefined;

  const endOf = ({ part, at = part.duration, beyond = 0 }: Place) =>
    round(starts.get(part)! + Math.min(at, part.duration) + beyond);

  let position = 0;
  for (const part of board) {
    const start = starts.get(part)!;
    if (part.chapter || chapters.length === 0) {
      position = 0;
      chapters.push({ ...(part.chapter ?? newChapter('')), start, duration: 0 });
      if (target?.kind === 'chapter' && target.part === part) found = chapters.at(-1);
    }
    const chapter = chapters.at(-1)!;
    chapter.duration = round(start + part.duration - chapter.start);
    const id = shotNumber(chapters.length - 1, position++);
    shots.push({ ...part.shot, id, start, duration: part.duration });
    if (target?.kind === 'picture' && target.part === part) found = shots.at(-1);

    for (const row of part.rows) {
      const times = { start: round(start + row.start), duration: row.duration };
      // One that starts after all pictures have ended is silent for now, and keeps its length.
      const silent = part === board.at(-1) && row.start >= part.duration;
      if (isLong(row) && !silent) {
        const end = endOf(row.end);
        const until = end > times.start + SLACK ? end : endOf({ part: chapterEnd(board, part) });
        // One that starts after its chapter has ended, because shots before it went away, also keeps it.
        if (until > times.start + SLACK) times.duration = Math.min(row.most ?? Infinity, round(until - times.start));
      }
      const item = { ...row.item, ...times };
      (lists[row.kind] as object[]).push(item);
      if (target?.kind === 'row' && target.row === row) found = item;
    }
  }

  // Each of these has one track, so a clip plays at most until the next one begins.
  const settle = (track: LongSound[]): LongSound[] => {
    // One left behind after the end of its picture may start later than what stands under the next.
    track.sort((a, b) => a.start - b.start);
    track.forEach((clip, index) => {
      const next = track[index + 1];
      if (!next) return;
      if (next.start < clip.start + SLACK) {
        const end = next.start + next.duration;
        next.start = round(clip.start + SHORTEST_SOUND);
        next.duration = Math.max(SHORTEST_SOUND, round(end - next.start));
      }
      const until = round(next.start - clip.start);
      // And exactly until then when that one only lets it go on.
      clip.duration = next.continues ? until : Math.min(clip.duration, until);
    });
    const named = nameSounds(track);
    const renamed = track.findIndex((clip) => clip === found);
    if (renamed >= 0) found = named[renamed];
    return named;
  };
  const settled = { music: settle(music), ambience: settle(ambience) };

  duration = lengthWith(duration, lines);
  const last = chapters.at(-1);
  if (last) last.duration = round(duration - last.start);

  const result: Cinematic = { ...cinematic, duration, chapters, shots, lines, ...settled, effects };
  if (pauses.length > 0 || cinematic.pauses) result.pauses = pauses;
  const at = found && listEntries(toScript(result)).findIndex(({ item }) => item === found);
  return { cinematic: complete(result), at };
}
