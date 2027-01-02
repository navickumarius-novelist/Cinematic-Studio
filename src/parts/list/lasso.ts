/** What a frame drawn with the mouse takes in. */

export interface Point {
  x: number;
  y: number;
}
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The frame between two corners, whichever was first, and no larger than what it is drawn on. */
export function frameOf(from: Point, to: Point, { width, height }: { width: number; height: number }): Box {
  const inside = (value: number, most: number) => Math.max(0, Math.min(value, most));
  const [x, y] = [inside(to.x, width), inside(to.y, height)];
  return {
    left: Math.min(from.x, x),
    top: Math.min(from.y, y),
    right: Math.max(from.x, x),
    bottom: Math.max(from.y, y),
  };
}

export const touches = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** How far to scroll in one step: nothing in the middle, and faster the further past an edge. */
export function scrollStep(at: number, start: number, end: number): number {
  const EDGE = 28;
  const past = at < start + EDGE ? at - (start + EDGE) : at > end - EDGE ? at - (end - EDGE) : 0;
  return Math.max(-24, Math.min(24, Math.round(past / 3)));
}
