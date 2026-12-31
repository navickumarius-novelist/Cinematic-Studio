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
