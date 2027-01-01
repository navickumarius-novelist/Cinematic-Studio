import type { Entry } from './script';

/** A chapter counts as reached when its heading is this close to the top, in pixels. */
const REACHED = 60;
/** Places on screen come in parts of a pixel, but scrolling is told in whole ones. */
const ROUNDING = 1;

interface View {
  top: number;
  bottom: number;
}

/** Which row is being read: the first that begins on screen, or the long one that fills it. */
export function rowBeingRead(tops: readonly number[], { top, bottom }: View): number {
  const begins = tops.findIndex((row) => row >= top - ROUNDING && row < bottom);
  return begins >= 0 ? begins : tops.findLastIndex((row) => row < top);
}

interface Scroll {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}

/** Which section is on screen. At the very end it is the last, even if that one is too short to reach the top. */
export function sectionOnScreen(tops: readonly number[], scroll: Scroll): number {
  const { scrollTop, clientHeight, scrollHeight } = scroll;
  if (scrollTop > 0 && scrollTop + clientHeight >= scrollHeight - ROUNDING) return tops.length - 1;
  return Math.max(0, tops.findLastIndex((top) => top <= scrollTop + REACHED));
}

/** Free space kept around the row being edited. */
const MARGIN = 8;

/**
 * How far to scroll so that a row can be seen. Of one taller than the screen, the place where the
 * cursor is: `read` says how much of its words comes before it, from 0 to 1.
 */
export function scrollToShow(row: View, view: View, read: number): number {
  const tall = row.bottom - row.top + 2 * MARGIN > view.bottom - view.top;
  if (tall) {
    const cursor = row.top + (row.bottom - row.top) * read;
    const middle = (view.top + view.bottom) / 2;
    // Not to and fro with every letter: only when the cursor comes near an edge.
    const near = (view.bottom - view.top) / 4;
    return Math.abs(cursor - middle) > near ? cursor - middle : 0;
  }
  if (row.top < view.top + MARGIN) return row.top - view.top - MARGIN;
  return Math.max(0, row.bottom + MARGIN - view.bottom);
}

export interface Placed extends View {
  at: number;
  kind: string;
}

/**
 * Where a carried row lands when it is let go: the place it goes below, or for a picture the place
 * it takes, which is that of another picture or of a row between it and the next one. `rows` stand
 * where they did before; `now` is where the carried one is. It passes another one when its edge
 * reaches the middle of that. Undefined where nothing would change.
 */
export function dropPlace(rows: readonly Placed[], at: number, now: View): number | undefined {
  const middle = ({ top, bottom }: View) => (top + bottom) / 2;
  const carried = rows.findIndex((row) => row.at === at);
  if (rows[carried]?.kind === 'picture') {
    const pictures = rows.filter(({ kind }) => kind === 'picture');
    const up = pictures.find((other) => other.at < at && middle(other) > now.top);
    const other = up ?? pictures.findLast((one) => one.at > at && middle(one) <= now.bottom);
    if (other) return other.at;
    // A chapter begins with its picture, so that one only changes places with other pictures.
    if (carried === 0 || rows[carried - 1]!.kind === 'chapter') return undefined;
    const ends = ({ kind }: Placed) => kind === 'picture' || kind === 'chapter';
    const next = rows.findIndex((row, index) => index > carried && ends(row));
    const above = rows.slice(rows.slice(0, carried).findLastIndex(ends) + 1, carried);
    const below = rows.slice(carried + 1, next < 0 ? undefined : next);
    return (
      above.find((row) => middle(row) > now.top) ?? below.findLast((row) => middle(row) <= now.bottom)
    )?.at;
  }
  const passed = (row: Placed) => row.at !== at && middle(row) <= (row.at < at ? now.top : now.bottom);
  let above = Math.max(0, rows.findLastIndex(passed));
  // Nothing stands between a heading and its first picture.
  if (rows[above]?.kind === 'chapter' && rows[above + 1]?.kind === 'picture') above += 1;
  return above === carried || above === carried - 1 ? undefined : rows[above]?.at;
}

/** Cues, which is all but lines, are one block when they follow each other, and a heading has more space around it. */
function neighbours(above: Placed, below: Placed): string {
  const kinds = [above.kind, below.kind];
  if (kinds.includes('chapter')) return kinds[0] === kinds[1] ? 'headings' : 'heading';
  return kinds.includes('line') ? 'line' : 'cues';
}

/** How far each row moves to make way, when the carried one is about to land at `onto`. */
export function makeWay(rows: readonly Placed[], at: number, onto: number | undefined): number[] {
  const order = rows.map((_, index) => index);
  const carried = rows.findIndex((row) => row.at === at);
  const target = rows.findIndex((row) => row.at === onto);
  if (carried < 0 || target < 0) return rows.map(() => 0);

  if (rows[carried]!.kind === 'picture' && rows[target]!.kind !== 'picture') {
    order.splice(carried, 1);
    order.splice(target, 0, carried);
  } else if (rows[carried]!.kind === 'picture') {
    // Only the pictures change places among themselves.
    const slots = order.filter((index) => rows[index]!.kind === 'picture');
    const pictures = slots.filter((index) => index !== carried);
    pictures.splice(slots.indexOf(target), 0, carried);
    slots.forEach((slot, index) => {
      order[slot] = pictures[index]!;
    });
  } else {
    order.splice(carried, 1);
    order.splice(order.indexOf(target) + 1, 0, carried);
  }

  const gaps = new Map([['cues', 0]]);
  rows.slice(1).forEach((row, index) => {
    const above = rows[index]!;
    gaps.set(neighbours(above, row), row.top - above.bottom);
  });
  const shifts = rows.map(() => 0);
  let end = rows[0]!.top;
  order.forEach((index, place) => {
    const { top, bottom } = rows[index]!;
    const above = rows[order[place - 1] ?? -1];
    const start = end + (above ? (gaps.get(neighbours(above, rows[index]!)) ?? 0) : 0);
    shifts[index] = start - top;
    end = start + bottom - top;
  });
  return shifts;
}

/**
 * The place of the row that has been reached at this moment: the last words or picture that began.
 * Music and sounds go on behind them. With the cues hidden only lines are seen, and until the first
 * line of a chapter begins it is the heading.
 */
export function rowAtTime(entries: readonly Entry[], time: number, cues: boolean): number | undefined {
  const at = entries.findLastIndex(
    ({ kind, item }) =>
      item.start <= time &&
      (kind === 'line' || kind === 'chapter' || (cues && (kind === 'picture' || kind === 'pause'))),
  );
  return at < 0 ? undefined : at;
}

/** A bigger step than this, in seconds, is somebody going to another moment and not the clock running. */
const JUMP = 0.5;

/** Whether somebody went to another moment. Otherwise time stood still or the clock was running. */
export const hasJumped = (from: number, to: number, playing: boolean) =>
  from !== to && (!playing || to < from || to - from > JUMP);
