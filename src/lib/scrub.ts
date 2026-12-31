import type { PointerEvent } from 'react';

/** Press or drag across an element to pick a point on it. Reports pixels from its left edge, and its width. */
export function scrub(onMove: (x: number, width: number) => void) {
  const report = (event: PointerEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    onMove(event.clientX - left, width);
  };

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      report(event);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) report(event);
    },
  };
}
