import { type PointerEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { KeyedShot } from '../data/belonging';
import { isUndoKey } from '../lib/undoKey';
import { LENGTH_STEP, type Place, SHORTEST_SHOT, type Scene, placeAt } from './shots';

/** What a shot on the timeline says about itself: its key, and that this part of it is its edge. */
export const SHOT = 'data-shot';
export const EDGE = 'data-edge';

/** A pointer that moves less than this is a click. In pixels. */
const STILL = 5;
/** This close to the side of the timeline it scrolls by itself, this fast in pixels a second. */
const NEAR = 40;
const SPEED = 600;

interface Held {
  kind: 'move' | 'edge';
  shot: KeyedShot;
  pointer: number;
  from: { x: number; y: number };
  x: number;
  y: number;
  /** The moment on the timeline that was taken hold of. */
  time: number;
  moved: boolean;
  length: number;
  place?: Place;
}

/** A shot on its way to another place. */
export interface Carried {
  shot: KeyedShot;
  x: number;
  y: number;
  /** Missing where it cannot land. */
  place?: Place;
}

interface Actions {
  scenes: readonly Scene[];
  scale: number;
  onStart: () => void;
  onMove: (shot: string, place: Place) => void;
  /** Undefined takes the length back to what it was. */
  onStretch: (shot: string, length: number | undefined) => void;
  onLength: (shot: string, length: number) => void;
}

/** Dragging a shot to another place, or its right edge to change its length. */
export function useShotDrag(view: RefObject<HTMLElement | null>, actions: Actions) {
  const [carried, setCarried] = useState<Carried>();
  const [active, setActive] = useState(false);
  const held = useRef<Held>(undefined);
  /** The click that ends a drag is not a click on the shot. */
  const justDragged = useRef(false);
  /** The newest actions, for what runs between two redraws. */
  const latest = useRef(actions);
  useLayoutEffect(() => {
    latest.current = actions;
  });

  const timeAt = (x: number) => {
    const element = view.current;
    if (!element) return 0;
    return (element.scrollLeft + x - element.getBoundingClientRect().left) / latest.current.scale;
  };

  const follow = (now: Held) => {
    if (now.kind === 'edge') {
      const wanted = now.shot.duration + timeAt(now.x) - now.time;
      const length = Math.max(SHORTEST_SHOT, Math.round(wanted / LENGTH_STEP) * LENGTH_STEP);
      if (length === now.length) return;
      now.length = length;
      latest.current.onStretch(now.shot.key, length);
      return;
    }
    const area = view.current?.getBoundingClientRect();
    const above = area && now.y >= area.top && now.y <= area.bottom && now.x >= area.left && now.x <= area.right;
    now.place = above ? placeAt(latest.current.scenes, timeAt(now.x)) : undefined;
    setCarried({ shot: now.shot, x: now.x, y: now.y, place: now.place });
  };

  const stop = (keep: boolean) => {
    const now = held.current;
    held.current = undefined;
    setActive(false);
    setCarried(undefined);
    if (!now?.moved) return;
    justDragged.current = true;
    const { onLength, onStretch, onMove } = latest.current;
    if (now.kind === 'edge') {
      onStretch(now.shot.key, undefined);
      if (keep && now.length !== now.shot.duration) onLength(now.shot.key, now.length);
    } else if (keep && now.place) onMove(now.shot.key, now.place);
  };

  // Everything the two handlers below need is in refs, so the newest render does not matter.
  const run = useRef({ follow, stop });
  useLayoutEffect(() => {
    run.current = { follow, stop };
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
        // Only towards the side: a shot taken hold of beside one stays under a pointer that rests.
        if (now.x > Math.max(right - NEAR, now.from.x)) element.scrollLeft += far;
        else if (now.x < Math.min(left + NEAR, now.from.x)) element.scrollLeft -= far;
        if (element.scrollLeft !== before) run.current.follow(now);
      }
      frame = requestAnimationFrame(step);
    });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') run.current.stop(false);
      // The shot in hand could be one that Undo takes away.
      else if (isUndoKey(event)) event.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [active, view]);

  return {
    carried,
    timeAt,
    /** Whether the click that just arrived only ended a drag. */
    wasDrag: () => justDragged.current,
    hand: {
      /** True when a shot was taken hold of. */
      onPointerDown(event: PointerEvent): boolean {
        justDragged.current = false;
        const target = event.target as Element;
        const element = target.closest(`[${SHOT}]`);
        const key = element?.getAttribute(SHOT);
        const shot = latest.current.scenes.flatMap(({ shots }) => shots).find((one) => one.key === key);
        if (!element || !shot) return false;
        if (event.button !== 0 || held.current) return true;
        element.setPointerCapture(event.pointerId);
        const { clientX: x, clientY: y, pointerId: pointer } = event;
        held.current = {
          kind: target.closest(`[${EDGE}]`) ? 'edge' : 'move',
          shot,
          pointer,
          from: { x, y },
          x,
          y,
          time: timeAt(x),
          moved: false,
          length: shot.duration,
        };
        return true;
      },
      onPointerMove(event: PointerEvent) {
        const now = held.current;
        if (!now || now.pointer !== event.pointerId) return;
        now.x = event.clientX;
        now.y = event.clientY;
        if (!now.moved) {
          if (Math.hypot(now.x - now.from.x, now.y - now.from.y) < STILL) return;
          now.moved = true;
          setActive(true);
          latest.current.onStart();
        }
        follow(now);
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
