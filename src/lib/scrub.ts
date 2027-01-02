import type { PointerEvent } from 'react';

import { clamp } from './time';

/**
 * Press or drag across an element to pick a point on it. Reports pixels from its left edge, and its
 * width.
 *
 * A drag stops at the edges of the parent, which may show only part of the element. Going further
 * would let the timeline scroll after the pointer, which moves the time under the pointer, which
 * scrolls again, all the way to the end. `held` is told when it is taken hold of, and let go.
 */
export function scrub(onMove: (x: number, width: number) => void, held?: { onHold: () => void; onRelease: () => void }) {
  const report = (event: PointerEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const shown = event.currentTarget.parentElement?.getBoundingClientRect();
    const x = shown ? clamp(event.clientX, shown.left, shown.right) : event.clientX;
    onMove(x - left, width);
  };

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      held?.onHold();
      report(event);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) report(event);
    },
    /** However it ends. */
    onLostPointerCapture: () => held?.onRelease(),
  };
}
