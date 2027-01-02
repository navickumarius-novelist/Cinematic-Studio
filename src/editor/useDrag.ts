import { type PointerEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { isUndoKey } from '../lib/undoKey';

/** A pointer that moves less than this is a click. In pixels. */
const STILL = 5;
/** This close to the side of the timeline it scrolls by itself, this fast in pixels a second. */
const NEAR = 40;
const SPEED = 600;

export interface Point {
  x: number;
  y: number;
}

interface Held<T> {
  thing: T;
  pointer: number;
  from: Point;
  at: Point;
  moved: boolean;
}

interface Actions<T> {
  /** It has moved far enough to be a drag. */
  onStart: (thing: T, event: PointerEvent) => void;
  onFollow: (thing: T, at: Point) => void;
  /** Only after a start. `keep` is false when the drag was given up. */
  onEnd: (thing: T, keep: boolean) => void;
}

/** What all dragging on the timeline shares: when it begins and ends, and scrolling at the sides. */
export function useDrag<T>(view: RefObject<HTMLElement | null>, actions: Actions<T>) {
  const [active, setActive] = useState(false);
  const held = useRef<Held<T>>(undefined);
  /** The click that ends a drag is not a click on what was dragged. */
  const justDragged = useRef(false);

  const stop = (keep: boolean) => {
    const now = held.current;
    held.current = undefined;
    setActive(false);
    if (!now?.moved) return;
    justDragged.current = true;
    actions.onEnd(now.thing, keep);
  };

  /** The newest actions, for what runs between two redraws. */
  const run = useRef({ follow: actions.onFollow, stop });
  useLayoutEffect(() => {
    run.current = { follow: actions.onFollow, stop };
  });
  useEffect(() => {
    if (!active) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function step(time) {
      const far = (Math.max(0, time - last) / 1000) * SPEED;
      last = time;
      const element = view.current;
      const now = held.current;
      if (element && now) {
        const { left, right } = element.getBoundingClientRect();
        const before = element.scrollLeft;
        // Only towards the side: what was taken hold of beside one stays under a pointer that rests.
        if (now.at.x > Math.max(right - NEAR, now.from.x)) element.scrollLeft += far;
        else if (now.at.x < Math.min(left + NEAR, now.from.x)) element.scrollLeft -= far;
        if (element.scrollLeft !== before) run.current.follow(now.thing, now.at);
      }
      frame = requestAnimationFrame(step);
    });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') run.current.stop(false);
      // What is in hand could be something that Undo takes away.
      // And the space bar would press what was taken hold of, which still has the focus.
      else if (isUndoKey(event) || event.key === ' ') event.preventDefault();
    };
    const onUp = (event: KeyboardEvent) => {
      if (event.key === ' ') event.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onUp, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onUp, true);
    };
  }, [active, view]);

  return {
    active,
    /** Whether the click that just arrived only ended a drag. */
    wasDrag: () => justDragged.current,
    /** Every press starts anew, whatever it is on. */
    forget: () => {
      justDragged.current = false;
    },
    isHeld: () => held.current !== undefined,
    take(event: PointerEvent, thing: T) {
      const at = { x: event.clientX, y: event.clientY };
      held.current = { thing, pointer: event.pointerId, from: at, at, moved: false };
    },
    hand: {
      onPointerMove(event: PointerEvent) {
        const now = held.current;
        if (!now || now.pointer !== event.pointerId) return;
        // It was let go where nobody could tell.
        if (event.buttons === 0) return stop(false);
        now.at = { x: event.clientX, y: event.clientY };
        if (!now.moved) {
          if (Math.hypot(now.at.x - now.from.x, now.at.y - now.from.y) < STILL) return;
          now.moved = true;
          setActive(true);
          actions.onStart(now.thing, event);
        }
        actions.onFollow(now.thing, now.at);
      },
      onPointerUp(event: PointerEvent) {
        if (held.current?.pointer === event.pointerId) stop(true);
      },
      onPointerCancel(event: PointerEvent) {
        if (held.current?.pointer === event.pointerId) stop(false);
      },
    },
  };
}
