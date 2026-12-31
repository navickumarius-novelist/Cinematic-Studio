import type { PointerEvent } from 'react';
import { expect, it, vi } from 'vitest';

import { scrub } from './scrub';

/** An element 3000 wide, scrolled by 1000 inside a view that shows 500 to 1500 on the screen. */
function dragTo(clientX: number) {
  const onMove = vi.fn();
  scrub(onMove).onPointerMove({
    clientX,
    pointerId: 1,
    currentTarget: {
      hasPointerCapture: () => true,
      getBoundingClientRect: () => ({ left: -500, width: 3000 }),
      parentElement: { getBoundingClientRect: () => ({ left: 500, right: 1500 }) },
    },
  } as unknown as PointerEvent<HTMLElement>);
  return onMove.mock.lastCall;
}

it('reports the place under the pointer', () => {
  expect(dragTo(800)).toEqual([1300, 3000]);
});

it('stops at the edges of what is shown, so the timeline does not run away', () => {
  expect(dragTo(1900)).toEqual([2000, 3000]);
  expect(dragTo(100)).toEqual([1000, 3000]);
});
