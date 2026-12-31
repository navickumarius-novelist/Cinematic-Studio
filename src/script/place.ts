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
