import { SLACK, latestStart, round } from '../data/belonging';
import type { Cinematic, Line } from '../data/cinematic';
import {
  type Board,
  type BoardRow,
  type Part,
  type Place,
  SHORTEST_SOUND,
  type Target,
  chapterEnd,
  newPart,
  putTogether,
  takeApart,
} from './board';
import { isLong } from './script';

/**
 * The rules of editing a script, the same on the phone and on the computer. Each takes a cinematic
 * and a place in `listEntries`, and gives the changed cinematic with the place the row has moved
 * to. Undefined means that it cannot be done there. When everything happens follows from the script.
 */
export interface Edited {
  cinematic: Cinematic;
  /** The row to go on with. Missing after one was removed. */
  at?: number;
}

export type Addable = 'line' | 'pause' | 'picture' | 'music' | 'ambience' | 'effect' | 'chapter';

export const NARRATOR = 'Narrator';

/** All in seconds. */
export const SHORTEST_PICTURE = 4;
const SHORTEST_LINE = 1;
const SILENCE = 3;
const EFFECT = 2;
/** Between the start of a picture and its first words. */
const LEAD = 1;
/** Between two lines. */
const GAP = 0.5;
/** Between the last words and the end of the picture. */
const TAIL = 1;
/** Keeps two things in their order when the earlier one would otherwise be listed second. */
const STEP = 0.1;

/** How long the words take to say: a calm voice says about 14 letters a second. */
export const speakingTime = (text: string): number =>
  Math.max(SHORTEST_LINE, Math.round((0.5 + text.trim().length / 14) * 10) / 10);

/** What starts together is listed in this order, as in `toScript`. */
const rank = { music: 1, ambience: 2, effect: 3, pause: 4, line: 5 };

const isSpeech = ({ kind }: BoardRow) => kind === 'line' || kind === 'pause';
const endOf = ({ start, duration }: BoardRow) => start + duration;
const latest = (times: number[]) => Math.max(0, ...times);

/** Until when, counted from the start of this part, words from an earlier picture still sound. */
function carriedInto(board: Board, part: Part): number {
  let carried = 0;
  for (const earlier of board) {
    if (earlier === part) break;
    carried = Math.max(carried, speechEnd(earlier)) - earlier.duration;
  }
  return round(Math.max(0, carried));
}

/** Asked for every picture before another one, so it makes no lists on the way. */
function speechEnd({ rows }: Part): number {
  let end = 0;
  for (const row of rows) if (isSpeech(row)) end = Math.max(end, endOf(row));
  return end;
}
const effectEnd = ({ rows }: Part) => latest(rows.filter(({ kind }) => kind === 'effect').map(endOf));

/** Goes through all parts, each with what `carriedInto` says of it, without counting anew for each. */
function eachCarried(board: Board, visit: (part: Part, carried: number) => void) {
  let carried = 0;
  for (const part of board) {
    visit(part, round(Math.max(0, carried)));
    carried = Math.max(carried, speechEnd(part)) - part.duration;
  }
}

/** Notes what lies over something else before the change, so that the change does not pull it apart. */
const noteOverlaps = (board: Board) =>
  eachCarried(board, (part, carried) => {
    let spokenUntil = carried;
    let effectUntil = 0;
    for (const row of part.rows) {
      if (isSpeech(row)) {
        row.over = Math.max(0, spokenUntil - row.start);
        spokenUntil = Math.max(spokenUntil, endOf(row));
      } else if (row.kind === 'effect') {
        row.over = Math.max(0, effectUntil - row.start);
        effectUntil = endOf(row);
      }
    }
  });

/** Moves rows later where they would overlap, or be listed in another order than they stand in. */
function straighten(board: Board, part: Part) {
  let spokenUntil = carriedInto(board, part);
  part.rows.forEach((row, index) => {
    const previous = part.rows[index - 1];
    let earliest = 0;
    if (previous) earliest = previous.start + (rank[previous.kind] > rank[row.kind] ? STEP : 0);
    if (!isSpeech(row)) {
      const same = part.rows.slice(0, index).findLast(({ kind }) => kind === row.kind);
      if (same) earliest = Math.max(earliest, isLong(row) ? same.start + SHORTEST_SOUND : endOf(same) - (row.over ?? 0));
    } else if (row.start < spokenUntil - (row.over ?? 0) - SLACK) {
      earliest = Math.max(earliest, spokenUntil + GAP);
    }
    if (row.start < earliest) row.start = round(earliest);
    if (isSpeech(row)) spokenUntil = Math.max(spokenUntil, endOf(row));
  });
}

/**
 * Changes what stands under a picture and lets the picture adapt: it gets longer when the words
 * need it, and shorter again if it was no longer than they needed.
 */
function adapt(board: Board, part: Part, change: () => void) {
  const { duration } = part;
  const room = duration - speechEnd(part);
  const effectRoom = duration - effectEnd(part);
  // Music that starts after all pictures have ended does not ask for a longer one.
  const late = part.rows.filter((row) => isLong(row) && row.start >= duration);
  const silent = new Map(late.map((row) => [row, row.start]));
  change();
  straighten(board, part);
  const fitted = room <= TAIL + SLACK || effectRoom <= SLACK;
  const lastStart = latest(part.rows.filter((row) => silent.get(row) !== row.start).map(({ start }) => start));
  part.duration = round(
    Math.max(
      fitted ? Math.min(SHORTEST_PICTURE, duration) : duration,
      speechEnd(part) + Math.min(room, TAIL),
      // What already sounded on over the next picture may go on doing so.
      effectEnd(part) + Math.min(effectRoom, 0),
      // Whatever starts under a picture has to start before the next one.
      part.rows.length > 0 ? lastStart + GAP : 0,
    ),
  );
}

/** Puts rows under a picture. The first one finds its time there, and the others keep theirs to it. */
function insert(board: Board, part: Part, index: number, ...rows: BoardRow[]) {
  const first = rows[0]!;
  adapt(board, part, () => {
    const before = part.rows.slice(0, index);
    const previous = before.at(-1);
    const spoken = Math.max(carriedInto(board, part), latest(before.filter(isSpeech).map(endOf)));
    let start: number;
    if (isSpeech(first)) {
      start = spoken > 0 ? spoken + GAP : LEAD;
      if (previous?.kind === 'effect') start = Math.max(start, endOf(previous));
    } else {
      start = previous ? (isLong(previous) ? previous.start : endOf(previous)) : 0;
    }
    if (previous) start = Math.max(start, previous.start + (rank[previous.kind] > rank[first.kind] ? STEP : 0));
    let shift = start - first.start;
    // When one of them has to wait for what stands there already, all of them do.
    const words = rows.find(isSpeech);
    if (words && words.start + shift < spoken - SLACK) shift = spoken + GAP - words.start;
    for (const kind of ['music', 'ambience', 'effect']) {
      const same = before.findLast((row) => row.kind === kind);
      const next = rows.find((row) => row.kind === kind);
      if (same && next) shift = Math.max(shift, (isLong(same) ? same.start + SHORTEST_SOUND : endOf(same)) - next.start);
    }
    for (const row of rows) row.start = round(row.start + shift);
    part.rows.splice(index, 0, ...rows);
  });
}

/** Takes out rows that stand right below each other, and closes the hole their words leave. */
function takeOut(board: Board, part: Part, ...rows: BoardRow[]) {
  adapt(board, part, () => {
    const index = part.rows.indexOf(rows[0]!);
    part.rows.splice(index, rows.length);
    const spoken = rows.filter(isSpeech);
    const from = spoken[0]?.start;
    if (from === undefined) return;
    const after = part.rows.slice(index);
    const next = after.find(isSpeech);
    const hole = (next ? next.start : latest(spoken.map(endOf))) - from;
    for (const later of after) later.start = round(Math.max(later.start - hole, from));
  });
}

/** Runs one change on a cinematic taken apart. */
function edit(
  cinematic: Cinematic,
  at: number,
  change: (board: Board, target: Target, targets: Target[]) => Target | 'none' | undefined,
): Edited | undefined {
  const { board, targets } = takeApart(cinematic);
  const target = targets[at];
  noteOverlaps(board);
  const next = target && change(board, target, targets);
  if (!next) return undefined;
  settleCarried(board);
  return putTogether(cinematic, board, next === 'none' ? undefined : next);
}

/** Words that sound on over the next picture may by now reach the first ones there. */
const settleCarried = (board: Board) =>
  eachCarried(board, (part, carried) => {
    const first = part.rows.find(isSpeech);
    if (first && first.start < carried - (first.over ?? 0) - SLACK) adapt(board, part, () => undefined);
  });

/** Changes a line and how long it is. What comes after it keeps its distance, and its picture adapts. */
function resize(board: Board, part: Part, row: Extract<BoardRow, { kind: 'line' }>, item: Line, duration: number) {
  adapt(board, part, () => {
    const end = endOf(row);
    row.item = item;
    row.duration = round(duration);
    const moved = endOf(row) - end;
    for (const later of part.rows.slice(part.rows.indexOf(row) + 1)) {
      if (later.start >= end - SLACK) later.start = round(later.start + moved);
    }
  });
}

/** Changes the words of any row: a line, a cue, a description or a chapter's title. */
export const setText = (cinematic: Cinematic, at: number, text: string) =>
  edit(cinematic, at, (board, target) => {
    const { part } = target;
    if (target.kind === 'chapter') part.chapter = { ...part.chapter!, title: text };
    else if (target.kind === 'picture') part.shot = { ...part.shot, description: text };
    else if (target.row.kind === 'pause') target.row.item = { ...target.row.item, text };
    else if (target.row.kind === 'line') {
      const { row } = target;
      const line = row.item;
      // A voice is as long as it is, whatever is written. Otherwise only the difference counts, so a
      // length that came from somewhere else is not lost.
      const longer = line.voice ? 0 : speakingTime(text) - speakingTime(line.text);
      resize(board, part, row, { ...line, text }, line.voice ? row.duration : Math.max(SHORTEST_LINE, row.duration + longer));
    } else if (isLong(target.row) && target.row.item.continues) return undefined;
    else target.row.item = { ...target.row.item, name: text };
    return target;
  });

/** Gives a line to another character. */
export const setSpeaker = (cinematic: Cinematic, at: number, speaker: string) =>
  edit(cinematic, at, (_, target) => {
    if (target.kind !== 'row' || target.row.kind !== 'line') return undefined;
    target.row.item = { ...target.row.item, speaker };
    return target;
  });

/** Gives a line a recording and its length. `said` is what it says there, when the line was changed since. */
export const setVoice = (
  cinematic: Cinematic,
  at: number,
  sound: string,
  duration: number,
  said?: Pick<Line, 'speaker' | 'text'>,
) =>
  edit(cinematic, at, (board, target) => {
    if (target.kind !== 'row' || target.row.kind !== 'line') return undefined;
    const { speaker, text } = said ?? target.row.item;
    resize(board, target.part, target.row, { ...target.row.item, voice: { sound, speaker, text } }, duration);
    return target;
  });

/** Adds an empty line at a moment, or after the one that is heard then. The script must have a picture. */
export function addLineAt(cinematic: Cinematic, time: number): Edited | undefined {
  return edit(cinematic, 0, (board) => {
    const part = board.findLast(({ shot }) => shot.start <= time + SLACK) ?? board[0];
    if (!part) return undefined;
    const row = newRow(board, part, 'line');
    // At the very end, it is still in the last picture.
    const start = round(Math.max(0, Math.min(time - part.shot.start, latestStart(part.duration))));
    adapt(board, part, () => {
      row.start = start;
      const next = part.rows.findIndex((other) => other.start > start);
      part.rows.splice(next < 0 ? part.rows.length : next, 0, row);
    });
    return { kind: 'row', part, row };
  });
}

/**
 * Lets the music or ambience before a row go on there, or another one start. What goes on takes its
 * name from the one before it, so another one begins without a name.
 */
export const setContinues = (cinematic: Cinematic, at: number, continues: boolean) =>
  edit(cinematic, at, (board, target) => {
    if (target.kind !== 'row' || !isLong(target.row)) return undefined;
    const { row } = target;
    if (continues && allRows(board).find(({ kind }) => kind === row.kind) === row) return undefined;
    if (continues !== Boolean(row.item.continues)) {
      row.item = continues ? { ...row.item, continues } : { ...none, name: '' };
    }
    return target;
  });

const none = { start: 0, duration: 0 };

function newRow(board: Board, part: Part, kind: Exclude<Addable, 'picture' | 'chapter'>): BoardRow {
  if (kind === 'line') {
    const duration = speakingTime('');
    return { kind, start: 0, duration, item: { ...none, speaker: NARRATOR, text: '' } };
  }
  if (kind === 'pause') return { kind, start: 0, duration: SILENCE, item: { ...none, text: '' } };
  const item = { ...none, name: '' };
  if (kind === 'effect') return { kind, start: 0, duration: EFFECT, item };
  return { kind, ...none, item, end: { part: chapterEnd(board, part) } };
}

const allRows = (board: Board) => board.flatMap(({ rows }) => rows);

/** Other music or ambience that starts where the earlier one was going on leaves no silence before it. */
function takeOver(board: Board, part: Part, row: BoardRow) {
  if (!isLong(row)) return;
  const track = allRows(board).filter(isLong).filter(({ kind }) => kind === row.kind);
  const index = track.indexOf(row);
  const before = track[index - 1];
  if (before && track[index + 1]?.item.continues) before.end = { part: chapterEnd(board, part) };
}

/** Puts a new picture after `part`; the rows from `index` on go under it. */
function split(board: Board, part: Part, index: number, chapterTitle?: string): Part {
  const added = newPart(chapterTitle);
  added.duration = SHORTEST_PICTURE;
  const wasLast = chapterEnd(board, part) === part;
  board.splice(board.indexOf(part) + 1, 0, added);
  const moved = part.rows.slice(index);
  for (const row of allRows(board)) {
    if (!('end' in row) || row.end.part !== part) continue;
    // What played to the end of the chapter still does; what a new chapter cuts off stays behind.
    const goesOn = row.end.at === undefined && wasLast && chapterTitle === undefined;
    if (moved.includes(row) || goesOn) row.end = { part: added };
  }
  if (moved.length > 0) {
    const shift = Math.min(...moved.map((row) => row.start - (isSpeech(row) ? LEAD : 0)));
    part.rows = part.rows.slice(0, index);
    part.duration = round(Math.max(SHORTEST_PICTURE, speechEnd(part) + TAIL, effectEnd(part)));
    for (const row of moved) row.start = round(Math.max(0, row.start - shift));
    adapt(board, part, () => undefined);
    adapt(board, added, () => {
      added.rows = moved;
    });
  }
  return added;
}

/** Adds something right below a row. */
export const add = (cinematic: Cinematic, at: number, kind: Addable) =>
  edit(cinematic, at, (board, target) => {
    const { part } = target;
    if (kind === 'picture' && target.kind === 'chapter') {
      const first: Part = { ...newPart(), duration: SHORTEST_PICTURE, chapter: part.chapter };
      part.chapter = undefined;
      board.splice(board.indexOf(part), 0, first);
      return { kind: 'picture', part: first };
    }
    const index = target.kind === 'row' ? part.rows.indexOf(target.row) + 1 : 0;
    if (kind === 'picture') return { kind, part: split(board, part, index) };
    if (kind === 'chapter') {
      const next = board[board.indexOf(part) + 1];
      // With a picture right below, the chapter simply begins there.
      if (index === part.rows.length && next && !next.chapter) {
        next.chapter = newPart('').chapter;
        return { kind, part: next };
      }
      return { kind, part: split(board, part, index, '') };
    }
    const row = newRow(board, part, kind);
    insert(board, part, index, row);
    takeOver(board, part, row);
    return { kind: 'row', part, row };
  });

/** Moves a row to right below another one, wherever that stands. A picture takes the place of what stands there. */
export const moveTo = (cinematic: Cinematic, at: number, below: number) =>
  edit(cinematic, at, (board, target, targets) => {
    const there = targets[below];
    if (!there || target.kind === 'chapter') return undefined;
    const { part } = target;
    if (target.kind === 'picture') {
      return there.kind === 'row'
        ? passRows(board, part, there.part, there.part.rows.indexOf(there.row))
        : movePicture(board, part, there.part);
    }

    const { row } = target;
    const from = part.rows.indexOf(row);
    let index = there.kind === 'row' ? there.part.rows.indexOf(there.row) + 1 : 0;
    // It leaves its own place first.
    if (there.part === part && index > from) index -= 1;
    if (there.part === part && index === from) return undefined;
    moveRows(board, part, [row], there.part, index);
    return { kind: 'row', part: there.part, row };
  });

/** The moment so long after the start of a part, which can be in a later one, but not after the last. */
function momentAfter(board: Board, part: Part, time: number): Place {
  const next = board[board.indexOf(part) + 1];
  if (time < part.duration - SLACK) return { part, at: time };
  if (next && time > part.duration + SLACK) return momentAfter(board, next, round(time - part.duration));
  return { part };
}

/** Moves rows that stand right below each other, without changing how they are timed among themselves. */
function moveRows(board: Board, from: Part, rows: BoardRow[], to: Part, index: number) {
  const [ending, until] = [chapterEnd(board, from), chapterEnd(board, to)];
  // What was given an end of its own keeps its length. The rest plays to the end of a chapter.
  const own: Extract<BoardRow, { end: Place }>[] = [];
  for (const row of rows) {
    if (!('end' in row)) continue;
    if (row.end.at !== undefined || row.end.part !== chapterEnd(board, row.end.part)) own.push(row);
    else if (until !== ending) row.end = { part: until };
  }
  takeOut(board, from, ...rows);
  // What they lay over before stays behind, but not what they lie over among themselves.
  for (const first of [rows.find(isSpeech), rows.find(({ kind }) => kind === 'effect')]) {
    if (first) first.over = undefined;
  }
  insert(board, to, index, ...rows);
  for (const row of rows) takeOver(board, to, row);
  for (const row of own) row.end = momentAfter(board, to, round(row.start + row.duration));
}

/**
 * A picture passes rows next to it: its own first ones go under the picture before it, or the last
 * ones of that come under it. Further away it takes the place of the picture there.
 */
function passRows(board: Board, part: Part, there: Part, index: number): Target | undefined {
  const previous = part.chapter ? undefined : board[board.indexOf(part) - 1];
  if (there === part) {
    // A chapter begins with its picture, and so does the script.
    if (!previous) return undefined;
    moveRows(board, part, part.rows.slice(0, index + 1), previous, previous.rows.length);
  } else if (there === previous) {
    moveRows(board, previous, previous.rows.slice(index), part, 0);
  } else return movePicture(board, part, there);
  return { kind: 'picture', part };
}

/** Only the pictures change places. The words and sounds stay as they are, and so does all timing. */
function movePicture(board: Board, from: Part, to: Part): Target | undefined {
  if (from === to) return undefined;
  const shots = board.map(({ shot }) => shot);
  shots.splice(board.indexOf(to), 0, ...shots.splice(board.indexOf(from), 1));
  board.forEach((part, index) => {
    part.shot = shots[index]!;
  });
  return { kind: 'picture', part: to };
}

/** Removes a row. What stood under a removed picture goes under the one before it. */
export const remove = (cinematic: Cinematic, at: number) =>
  edit(cinematic, at, (board, target) => {
    const { part } = target;
    if (target.kind === 'row') {
      const { kind, item } = target.row;
      for (const row of allRows(board)) {
        // A file that ended where this one begins may have been trimmed to there, so it does not get longer.
        const endsHere = 'end' in row && row.kind === kind && Math.abs(row.item.start + row.item.duration - item.start) < SLACK;
        if (endsHere && row.item.sound) row.most = row.item.duration;
      }
      takeOut(board, part, target.row);
      return 'none';
    }
    const index = board.indexOf(part);
    const previous = board[index - 1];
    if (target.kind === 'chapter') {
      if (!previous) return undefined;
      part.chapter = undefined;
      return 'none';
    }
    const next = board[index + 1];
    const empty = part.rows.length === 0;
    // A chapter needs a picture to begin with, and so does the script.
    const isFirst = part.chapter !== undefined || !previous;
    if (isFirst && !(empty && next && !next.chapter)) return undefined;

    const ending = allRows(board).filter((row) => 'end' in row && row.end.part === part);
    const heir = isFirst ? next! : previous!;
    const offset = empty || isFirst ? undefined : heir.duration;
    for (const row of ending) {
      if (!('end' in row)) continue;
      const { at: inside } = row.end;
      row.end = {
        part: previous ?? heir,
        at: offset !== undefined && inside !== undefined ? round(offset + inside) : undefined,
      };
    }
    if (part.chapter) heir.chapter = part.chapter;
    board.splice(index, 1);
    if (offset !== undefined) {
      for (const row of part.rows) row.start = round(offset + row.start);
      heir.rows.push(...part.rows);
      heir.duration = round(offset + part.duration);
    }
    return 'none';
  });

/** The first chapter, picture and line of an empty script. */
export function startScript(cinematic: Cinematic): Edited {
  const part = newPart('');
  part.duration = SHORTEST_PICTURE;
  const board = [part];
  const row = newRow(board, part, 'line');
  insert(board, part, 0, row);
  return putTogether(cinematic, board, { kind: 'row', part, row });
}

/** A row with its words, for writing many at once. `text` is the words or the name of the cue. */
export interface NewRow {
  kind: BoardRow['kind'];
  text: string;
  /** Only for lines. The narrator when missing. */
  speaker?: string;
  /** Only for music and ambience: the one before goes on here, and `text` is not used. */
  continues?: boolean;
}

/** A picture with what stands under it. */
export interface NewPicture {
  /** The title of the chapter that begins with this picture. */
  chapter?: string;
  title?: string;
  note?: string;
  description?: string;
  /** At least this long, in seconds. It gets longer when the words need it. */
  length?: number;
  rows: readonly NewRow[];
}

function writeRow(board: Board, part: Part, index: number, { kind, text, speaker, continues }: NewRow): BoardRow {
  const row = newRow(board, part, kind);
  if (row.kind === 'line') {
    row.item = { ...row.item, speaker: speaker ?? NARRATOR, text };
    row.duration = speakingTime(text);
  } else if (row.kind === 'pause') row.item = { ...row.item, text };
  else if (isLong(row) && continues) row.item = { ...row.item, continues };
  else row.item = { ...row.item, name: text };
  insert(board, part, index, row);
  takeOver(board, part, row);
  return row;
}

/** Without one of its kind before it, nothing can go on. */
const beginsByGoingOn = (board: Board) => {
  const long = allRows(board).filter(isLong);
  const first = [long.find(({ kind }) => kind === 'music'), long.find(({ kind }) => kind === 'ambience')];
  return first.some((row) => row?.item.continues);
};

/** Adds rows with their words right below a row, in this order. `at` is then the last of them. */
export const writeRows = (cinematic: Cinematic, at: number, rows: readonly NewRow[]) =>
  edit(cinematic, at, (board, target) => {
    const { part } = target;
    let next: Target = target;
    let index = target.kind === 'row' ? part.rows.indexOf(target.row) + 1 : 0;
    for (const row of rows) next = { kind: 'row', part, row: writeRow(board, part, index++, row) };
    return beginsByGoingOn(board) ? undefined : next;
  });

/**
 * Adds whole pictures before the one at `place`, or at the end. `first` puts them into the chapter
 * that begins at that place, and not into the one before it.
 */
export function writePictures(
  cinematic: Cinematic,
  place: number,
  pictures: readonly NewPicture[],
  first = false,
): Cinematic | undefined {
  const { board } = takeApart(cinematic);
  noteOverlaps(board);
  const before = board[place - 1];
  const after = board[place];
  const added = pictures.map(({ chapter, title, note, description, length = SHORTEST_PICTURE }) => {
    const part = newPart(chapter);
    part.shot = { ...part.shot, title, note, description };
    part.duration = length;
    return part;
  });
  if (first && after && added[0]) {
    added[0].chapter = after.chapter;
    after.chapter = undefined;
  } else if (before) {
    // What played to the end of the chapter still does.
    const begins = added.findIndex(({ chapter }) => chapter);
    const last = added.at(begins < 0 ? -1 : begins - 1);
    if (begins !== 0 && last && chapterEnd(board, before) === before) {
      for (const row of allRows(board)) {
        if ('end' in row && row.end.part === before && row.end.at === undefined) row.end = { part: last };
      }
    }
  }
  board.splice(place, 0, ...added);
  added.forEach((part, index) => {
    const { rows, length = 0 } = pictures[index]!;
    for (const row of rows) writeRow(board, part, part.rows.length, row);
    part.duration = Math.max(part.duration, length);
  });
  if (beginsByGoingOn(board)) return undefined;
  settleCarried(board);
  return putTogether(cinematic, board).cinematic;
}

/**
 * Moves music and ambience along with the pictures they start under, after something else has moved
 * only the pictures. What began under a picture that is gone begins with the next one it played
 * over, and goes away when there is none. Every shot needs its key.
 */
export function soundsFollow(before: Cinematic, after: Cinematic): Cinematic {
  const old = takeApart(before).board;
  const { board } = takeApart({ ...after, music: [], ambience: [] });
  const byKey = new Map(board.map((part) => [part.shot.key, part]));
  const now = (part: Part) => byKey.get(part.shot.key);
  // What was left behind after the last picture, and so was not heard before either.
  const silent = new Set<Part['rows'][number]>();
  for (const [index, part] of old.entries()) {
    for (const row of part.rows) {
      if (!('end' in row)) continue;
      const until = row.item.start + row.item.duration;
      const heard = old.slice(index).filter((one) => one === part || one.shot.start < until - SLACK);
      const left = heard.filter(now);
      const under = left[0] && now(left[0]);
      if (!under) continue;

      const { part: last, at, beyond } = row.end;
      const lastNow = now(last);
      let end: Place = { part: lastNow ?? now(left.at(-1)!)!, ...(lastNow && { at, beyond }) };
      // What played to the end of its chapter still does, whichever picture is the last there by now.
      if (at === undefined && !beyond && chapterEnd(old, last) === last) {
        end = { part: chapterEnd(board, chapterEnd(old, part) === last ? under : end.part) };
      }
      const moved = { ...row, start: now(part) ? row.start : 0, end };
      if (now(part) && row.start >= part.duration) silent.add(moved);
      under.rows.push(moved);
    }
  }
  for (const part of board) {
    // Only after the last picture is there room for it to stay silent.
    const stays = (row: Part['rows'][number]) =>
      part === board.at(-1) && silent.has(row) && row.start >= part.duration;
    const heard = part.rows.filter((row) => !stays(row));
    for (const kind of ['music', 'ambience']) {
      fitSounds(heard.filter((row) => row.kind === kind), part.duration);
    }
  }
  return putTogether(after, board).cinematic;
}

/** Lets every sound of one kind start while its picture is shown, in the same order, however short that is. */
function fitSounds(own: Part['rows'], duration: number) {
  const others = own.length - 1;
  const limit = others > 0 ? Math.max(latestStart(duration), duration / 2) : latestStart(duration);
  const gap = others > 0 ? Math.min(SHORTEST_SOUND, limit / others) : 0;
  own.forEach((row, index) => {
    row.start = round(Math.min(row.start, limit - (others - index) * gap));
  });
}
