import { type PointerEvent, type RefObject, useEffect, useRef, useState } from 'react';

import { dropPlace } from './place';

/** How long a finger rests on a row before it comes along, in milliseconds. */
const HOLD = 350;
/** A finger that moves further than this before that is scrolling. In pixels. */
const STILL = 8;
/** This close to an edge the script scrolls by itself. */
const EDGE = 56;
const SPEED = 9;

/** What a row that is carried says about itself: its place in `listEntries`, and what it is. */
export const PLACE = 'data-place';
export const KIND = 'data-kind';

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
  onDrop: (at: number, onto: number) => void,
) {
  const [carry, setCarry] = useState<Carry>();
  const now = useRef<{ pointer: number; x: number; y: number; timer?: number; carry?: Carry }>(undefined);
  /** The tap that ends a carry is not a tap on the row. */
  const justCarried = useRef(false);

  const stop = () => {
    clearTimeout(now.current?.timer);
    now.current = undefined;
    setCarry(undefined);
  };

  const look = () => {
    const element = view.current;
    const held = now.current;
    if (!element || !held?.carry) return;
    const rows = [...element.querySelectorAll<HTMLElement>(`[${PLACE}]`)].map((row) => ({
      ...edges(row),
      at: Number(row.getAttribute(PLACE)),
      kind: row.getAttribute(KIND) ?? '',
    }));
    const onto = dropPlace(rows, held.carry.at, held.y);
    if (onto === held.carry.onto) return;
    held.carry = { at: held.carry.at, onto };
    setCarry(held.carry);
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
  useEffect(() => {
    if (!carrying) return;
    let frame = 0;
    const scroll = () => {
      const element = view.current;
      const y = now.current?.y;
      if (element && y !== undefined) {
        const { top, bottom } = edges(element);
        if (y < top + EDGE) element.scrollTop -= SPEED;
        else if (y > bottom - EDGE) element.scrollTop += SPEED;
        latestLook.current();
      }
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(frame);
  }, [carrying, view]);
  useEffect(() => () => clearTimeout(now.current?.timer), []);

  const start = (event: PointerEvent) => {
    justCarried.current = false;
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
      setCarry({ at });
    }, HOLD);
    now.current = { pointer, x, y, timer };
  };
  const follow = (event: PointerEvent) => {
    const held = now.current;
    if (!held || event.pointerId !== held.pointer) return;
    if (!held.carry && Math.hypot(event.clientX - held.x, event.clientY - held.y) > STILL) return stop();
    if (held.carry) held.y = event.clientY;
  };
  const end = () => {
    look();
    const carried = now.current?.carry;
    justCarried.current = carried !== undefined;
    stop();
    if (carried?.onto !== undefined) onDrop(carried.at, carried.onto);
  };

  return {
    carry,
    hand: active
      ? {
          onPointerDown: start,
          onPointerMove: follow,
          onPointerUp: end,
          onPointerCancel: stop,
          onClickCapture: (event: { stopPropagation: () => void }) => {
            if (justCarried.current) event.stopPropagation();
            justCarried.current = false;
          },
          onContextMenu: (event: { preventDefault: () => void; target: EventTarget }) => {
            if (!(event.target as Element).closest('textarea')) event.preventDefault();
          },
        }
      : {},
  };
}

function edges(element: Element) {
  const { top, bottom } = element.getBoundingClientRect();
  return { top, bottom };
}
