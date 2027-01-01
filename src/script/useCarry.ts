import { type MouseEvent, type PointerEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { Cinematic } from '../data/cinematic';
import { sameContent } from '../saving/studio';
import { type Placed, dropPlace, makeWay } from './place';

/** How long a finger rests on a row before it comes along, in milliseconds. */
const HOLD = 350;
/** A finger that moves further than this before that is scrolling, and a mouse is carrying. In pixels. */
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
  /** The place of the row under it. */
  at: number;
  /** The cinematic in which that is its place. */
  seen: Cinematic;
  /** Where the finger came down, and how far down the screen it is now. */
  from: { x: number; y: number };
  y: number;
  timer: number;
  /** Set once the row comes along. */
  carry?: Carried;
}

interface Carried {
  at: number;
  /** All rows as they stood then, measured from the top of the script. */
  rows: (Placed & { element: HTMLElement })[];
  /** Where the script was scrolled to, and how far it goes: a row held below its end makes it longer. */
  scrolled: number;
  furthest: number;
  /** The row it would land below, or the picture whose place it would take. */
  onto?: number;
}

/** Moving rows: hold one with a finger or drag it with the mouse, the others make way, let go. */
export function useCarry(
  view: RefObject<HTMLElement | null>,
  active: boolean,
  cinematic: Cinematic,
  onDrop: (at: number, onto: number) => void,
) {
  const [state, setState] = useState<{ at: number; seen: Cinematic }>();
  // Changed from another device meanwhile, the script may have another row at that place.
  const carried = active && state && sameContent(state.seen, cinematic) ? state.at : undefined;
  const now = useRef<Held>(undefined);
  /** The tap that ends a carry is not a tap on the row. */
  const justCarried = useRef(false);

  const stop = () => {
    clearTimeout(now.current?.timer);
    now.current = undefined;
    setState(undefined);
  };

  // While a row is carried the page must not scroll under the finger, and near an edge it has to.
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
    const element = view.current;
    const carry = now.current?.carry;
    if (carried === undefined || !element || !carry) return;
    let last = performance.now();
    const step = (time: number) => {
      const held = now.current;
      const far = (Math.max(0, time - last) / 1000) * SPEED;
      last = time;
      if (held) {
        const { top, bottom } = element.getBoundingClientRect();
        // Only towards the edge: a row picked up beside one stays under a finger that rests.
        if (held.y < Math.min(top + EDGE, held.from.y - STILL)) element.scrollTop -= far;
        else if (held.y > Math.max(bottom - EDGE, held.from.y + STILL)) {
          element.scrollTop = Math.min(element.scrollTop + far, carry.furthest);
        }
        follow(held, carry, element.scrollTop);
      }
      frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    // Turned sideways, no row stands where it was measured.
    const letGo = () => {
      now.current = undefined;
      setState(undefined);
    };
    window.addEventListener('resize', letGo);
    return () => {
      window.removeEventListener('resize', letGo);
      cancelAnimationFrame(frame);
      for (const row of carry.rows) row.element.style.transform = '';
    };
  }, [carried, view]);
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
    const hold = () => {
      lift();
      navigator.vibrate?.(15);
    };
    // A mouse does not scroll by dragging, so it need not wait.
    const timer = event.pointerType === 'mouse' ? 0 : window.setTimeout(hold, HOLD);
    now.current = { pointer, at, seen: cinematic, from: { x, y }, y, timer };
  };
  const lift = () => {
    const held = now.current;
    const element = view.current;
    if (!held || !element) return;
    const { scrollTop: scrolled, scrollHeight, clientHeight } = element;
    const furthest = scrollHeight - clientHeight;
    held.carry = { at: held.at, rows: standing(element), scrolled, furthest };
    element.setPointerCapture(held.pointer);
    setState({ at: held.at, seen: held.seen });
  };
  const track = (event: PointerEvent) => {
    const held = now.current;
    if (!held || event.pointerId !== held.pointer) return;
    // The button was let go outside the script, which then heard nothing of it.
    if (event.pointerType === 'mouse' && !(event.buttons & 1)) return stop();
    if (!held.carry && Math.hypot(event.clientX - held.from.x, event.clientY - held.from.y) > STILL) {
      if (event.pointerType !== 'mouse') return stop();
      lift();
    }
    if (held.carry) held.y = event.clientY;
  };
  const end = () => {
    const held = now.current;
    const carry = held?.carry;
    justCarried.current = carry !== undefined;
    // Let go already, when the script changed meanwhile: then no row may move any more.
    const live = carried !== undefined;
    if (live && held && carry) follow(held, carry, view.current?.scrollTop ?? carry.scrolled);
    stop();
    if (live && carry?.onto !== undefined) onDrop(carry.at, carry.onto);
  };

  return {
    /** The row being carried. */
    carried,
    // Also after editing was turned off, so that a finger still down is let go.
    hand: {
      onPointerDown: start,
      onPointerMove: track,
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

/** Every row in its own place, whatever is scrolled to. */
function standing(view: HTMLElement): Carried['rows'] {
  const above = view.getBoundingClientRect().top - view.scrollTop;
  return [...view.querySelectorAll<HTMLElement>(`[${PLACE}]`)].map((element) => {
    const { top, bottom } = element.getBoundingClientRect();
    const [at, kind] = [Number(element.getAttribute(PLACE)), element.getAttribute(KIND) ?? ''];
    return { element, at, kind, top: top - above, bottom: bottom - above };
  });
}

/** Puts the carried row under the finger, and the others where they would stand after it lands. */
function follow({ from, y }: Held, carry: Carried, scrollTop: number) {
  const { rows, at } = carry;
  const moved = y - from.y + scrollTop - carry.scrolled;
  const row = rows.find((one) => one.at === at);
  if (!row) return;
  row.element.style.transform = `translateY(${moved}px)`;
  const onto = dropPlace(rows, at, { top: row.top + moved, bottom: row.bottom + moved });
  if (onto === carry.onto) return;
  carry.onto = onto;
  makeWay(rows, at, onto).forEach((shift, index) => {
    const { element } = rows[index]!;
    if (rows[index] !== row) element.style.transform = shift ? `translateY(${shift}px)` : '';
  });
}
