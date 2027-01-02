import { type PointerEvent, type RefObject, useState } from 'react';

import type { KeyedShot } from '../data/belonging';
import { LENGTH_STEP, type Place, SHORTEST_SHOT, type Scene, placeAt } from './shots';
import { useDrag } from './useDrag';

/** What a shot on the timeline says about itself: its key, and that this part of it is its edge. */
export const SHOT = 'data-shot';
export const EDGE = 'data-edge';

interface Held {
  kind: 'move' | 'edge';
  shot: KeyedShot;
  /** The moment on the timeline that was taken hold of. */
  time: number;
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
  timeAt: (x: number) => number;
  onStart: () => void;
  onMove: (shot: string, place: Place) => void;
  /** Undefined takes the length back to what it was. */
  onStretch: (shot: string, length: number | undefined) => void;
  onLength: (shot: string, length: number) => void;
}

/** Dragging a shot to another place, or its right edge to change its length. */
export function useShotDrag(view: RefObject<HTMLElement | null>, actions: Actions) {
  const { scenes, timeAt } = actions;
  const [carried, setCarried] = useState<Carried>();
  const { take, isHeld, hand, wasDrag, forget } = useDrag<Held>(view, {
    onStart: actions.onStart,
    onFollow(now, { x, y }) {
      if (now.kind === 'edge') {
        const wanted = now.shot.duration + timeAt(x) - now.time;
        const length = Math.max(SHORTEST_SHOT, Math.round(wanted / LENGTH_STEP) * LENGTH_STEP);
        if (length === now.length) return;
        now.length = length;
        actions.onStretch(now.shot.key, length);
        return;
      }
      const area = view.current?.getBoundingClientRect();
      const above = area && y >= area.top && y <= area.bottom && x >= area.left && x <= area.right;
      now.place = above ? placeAt(scenes, timeAt(x)) : undefined;
      setCarried({ shot: now.shot, x, y, place: now.place });
    },
    onEnd(now, keep) {
      setCarried(undefined);
      if (now.kind === 'edge') {
        actions.onStretch(now.shot.key, undefined);
        if (keep && now.length !== now.shot.duration) actions.onLength(now.shot.key, now.length);
      } else if (keep && now.place) actions.onMove(now.shot.key, now.place);
    },
  });

  return {
    carried,
    wasDrag,
    hand: {
      ...hand,
      /** True when a shot was taken hold of. */
      onPointerDown(event: PointerEvent): boolean {
        forget();
        const target = event.target as Element;
        const element = target.closest(`[${SHOT}]`);
        const key = element?.getAttribute(SHOT);
        const shot = scenes.flatMap(({ shots }) => shots).find((one) => one.key === key);
        if (!element || !shot) return false;
        if (event.button !== 0 || isHeld()) return true;
        element.setPointerCapture(event.pointerId);
        const kind = target.closest(`[${EDGE}]`) ? 'edge' : 'move';
        take(event, { kind, shot, time: timeAt(event.clientX), length: shot.duration });
        return true;
      },
    },
  };
}
