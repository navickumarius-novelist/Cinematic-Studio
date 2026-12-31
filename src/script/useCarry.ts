import { type MouseEvent, type PointerEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { Cinematic } from '../data/cinematic';
import { sameContent } from '../saving/studio';
import { dropPlace } from './place';

/** How long a finger rests on a row before it comes along, in milliseconds. */
const HOLD = 350;
/** A finger that moves further than this before that is scrolling. In pixels. */
const STILL = 8;
/** This close to an edge the script scrolls by itself. */
const EDGE = 56;
/** In pixels a second. */
const SPEED = 540;

/** What a row that is carried says about itself: its place in `listEntries`, and what it is. */
export const PLACE = 'data-place';
export const KIND = 'data-kind';

interface Held {
  pointer: number;
  /** Where the finger came down, and how far down the screen it is now. */
  from: { x: number; y: number };
  y: number;
  timer: number;
  carry?: Carry;
  /** Where the script was scrolled to at first, and how far the row has moved with the finger. */
  scrolled: number;
  shift: number;
}

export interface Carry {
  /** The row being carried. */
  at: number;
  /** The row it would land below, or the picture whose place it would take. */
  onto?: number;
}

/** Moving rows with a finger: hold one, carry it, let go. */
export function useCarry(
  view: RefObject<HTMLElement | null>,
  active: boolean,
  cinematic: Cinematic,
  onDrop: (at: number, onto: number) => void,
) {
  const [state, setState] = useState<Carry & { seen: Cinematic }>();
  // Changed from another device meanwhile, the script may have another row at that place.
  const carry = active && state && sameContent(state.seen, cinematic) ? state : undefined;
  const now = useRef<Held>(undefined);
  /** The tap that ends a carry is not a tap on the row. */
  const justCarried = useRef(false);

  const stop = () => {
    clearTimeout(now.current?.timer);
    now.current = undefined;
    setState(undefined);
  };

  const look = () => {
    const element = view.current;
    const held = now.current;
    if (!element || !held?.carry || !carry) return;
    const { at: carried } = held.carry;
    const rows = [...element.querySelectorAll<HTMLElement>(`[${PLACE}]`)].map((row) => {
      const at = Number(row.getAttribute(PLACE));
      // Its own place is where it was picked up.
      const shift = at === carried ? held.shift : 0;
      const { top, bottom } = edges(row);
      return { top: top - shift, bottom: bottom - shift, at, kind: row.getAttribute(KIND) ?? '' };
    });
    const onto = dropPlace(rows, carried, held.y);
    if (onto === held.carry.onto) return;
    held.carry = { ...held.carry, onto };
    setState({ ...held.carry, seen: carry.seen });
  };

  // While a row is carried the page must not scroll under the finger, and near an edge it has to.
  const carrying = carry !== undefined;
  const latestLook = useRef(look);
  useEffect(() => {
    latestLook.current = look;
  });
  useEffect(() => {
    const element = view.current;
    if (!element || !active) return;
    const hold = (event: Event) => {
      if (now.current?.carry) event.preventDefault();
    };
    element.addEventListener('touchmove', hold, { passive: false });
    return () => element.removeEventListener('touchmove', hold);
  }, [view, active]);
  useLayoutEffect(() => {
    if (!carrying) return;
    const row = view.current?.querySelector<HTMLElement>(`[${PLACE}="${now.current?.carry?.at}"]`);
    let last = performance.now();
    const scroll = (time: number) => {
      const element = view.current;
      const held = now.current;
      const far = (Math.max(0, time - last) / 1000) * SPEED;
      last = time;
      if (element && held) {
        const { top, bottom } = edges(element);
        // Only towards the edge: a row picked up beside one stays under a finger that rests.
        if (held.y < Math.min(top + EDGE, held.from.y - STILL)) element.scrollTop -= far;
        else if (held.y > Math.max(bottom - EDGE, held.from.y + STILL)) element.scrollTop += far;
        held.shift = held.y - held.from.y + element.scrollTop - held.scrolled;
        if (row) row.style.transform = `translateY(${held.shift}px)`;
        latestLook.current();
      }
      frame = requestAnimationFrame(scroll);
    };
    let frame = requestAnimationFrame(scroll);
    return () => {
      cancelAnimationFrame(frame);
      if (row) row.style.transform = '';
    };
  }, [carrying, view]);
  useEffect(() => () => clearTimeout(now.current?.timer), []);

  const start = (event: PointerEvent) => {
    justCarried.current = false;
    if (!active) return;
    // A second finger: this is not a carry.
    if (now.current) return stop();
    const target = event.target as Element;
    const row = target.closest(`[${PLACE}]`);
    // Headings stay, and among words being written a held finger selects them.
    if (!row || row.getAttribute(KIND) === 'chapter' || target.closest('textarea, [role=toolbar]')) return;
    if (event.button !== 0) return;
    const at = Number(row.getAttribute(PLACE));
    const { pointerId: pointer, clientX: x, clientY: y } = event;
    const timer = window.setTimeout(() => {
      if (!now.current) return;
      now.current.carry = { at };
      view.current?.setPointerCapture(pointer);
      navigator.vibrate?.(15);
      setState({ at, seen: cinematic });
    }, HOLD);
    const scrolled = view.current?.scrollTop ?? 0;
    now.current = { pointer, from: { x, y }, y, timer, scrolled, shift: 0 };
  };
  const follow = (event: PointerEvent) => {
    const held = now.current;
    if (!held || event.pointerId !== held.pointer) return;
    if (!held.carry && Math.hypot(event.clientX - held.from.x, event.clientY - held.from.y) > STILL) return stop();
    if (held.carry) held.y = event.clientY;
  };
  const end = () => {
    look();
    const carried = now.current?.carry;
    justCarried.current = carried !== undefined;
    stop();
    if (carry && carried?.onto !== undefined) onDrop(carried.at, carried.onto);
  };

  return {
    carry,
    // Also after editing was turned off, so that a finger still down is let go.
    hand: {
      onPointerDown: start,
      onPointerMove: follow,
      onPointerUp: end,
      onPointerCancel: stop,
      onClickCapture: (event: MouseEvent) => {
        if (justCarried.current) event.stopPropagation();
        justCarried.current = false;
      },
      onContextMenu: (event: MouseEvent) => {
        if (active && !(event.target as Element).closest('textarea')) event.preventDefault();
      },
    },
  };
}

function edges(element: Element) {
  const { top, bottom } = element.getBoundingClientRect();
  return { top, bottom };
}
