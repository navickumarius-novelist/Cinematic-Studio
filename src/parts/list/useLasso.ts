import { type PointerEvent as Press, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { POPUPS } from '../useClickOutside';
import { type Box, type Point, frameOf, scrollStep, touches } from './lasso';

/** Marks a row or a tile with its place, as a row can stand in several. */
export const ROW = 'data-row';
/** A hand is never quite still, so a click may move this far. In pixels. */
const STILL = 5;

/**
 * Choosing with a frame drawn by the mouse. With Ctrl or Shift, what was chosen stays chosen. A click
 * beside all rows chooses none. `onDraw` is missing where only one row can be chosen.
 */
export function useLasso(
  scroller: RefObject<HTMLDivElement | null>,
  chosen: readonly string[],
  /** Gets the places in the frame, in order, and the `id` of each row that stays chosen. */
  onDraw: ((framed: string[], before: readonly string[]) => void) | undefined,
) {
  const [frame, setFrame] = useState<Box>();
  const latest = useRef(onDraw);
  useLayoutEffect(() => {
    latest.current = onDraw;
  });
  const end = useRef<() => void>(undefined);
  useEffect(() => () => end.current?.(), []);
  /** A filter or a menu was open when the mouse was pressed, so that click only closes it. */
  const closing = useRef(false);
  useEffect(() => {
    // Heard first, while it is still open.
    const look = () => {
      closing.current = document.querySelector(POPUPS) !== null;
    };
    window.addEventListener('pointerdown', look, true);
    return () => window.removeEventListener('pointerdown', look, true);
  }, []);

  const press = (event: Press) => {
    const element = scroller.current;
    if (!element || event.button !== 0 || event.pointerType !== 'mouse') return;
    const target = event.target as Element;
    const button = target.closest('button');
    // A button of its own, such as a tick box. A hand that shakes on it still means a click.
    if (button && (button.getAttribute('role') === 'checkbox' || !button.closest(`[${ROW}]`))) return;
    const screen = element.getBoundingClientRect();
    const right = screen.left + element.clientWidth;
    const bottom = screen.top + element.clientHeight;
    // The scroll bar.
    if (event.clientX >= right || event.clientY >= bottom) return;
    end.current?.();

    const onPage = ({ x, y }: Point) => ({
      x: x - screen.left + element.scrollLeft,
      y: y - screen.top + element.scrollTop,
    });
    const first = { x: event.clientX, y: event.clientY };
    const from = onPage(first);
    const size = { width: element.scrollWidth, height: element.scrollHeight };
    const adds = event.ctrlKey || event.metaKey || event.shiftKey;
    const before = adds ? chosen : [];
    const onNothing = !closing.current && !target.closest(`[${ROW}]`);
    let now: Point = first;
    let drawing = false;
    let next = 0;

    const draw = () => {
      const box = frameOf(from, onPage(now), size);
      setFrame(box);
      const framed = [...element.querySelectorAll(`[${ROW}]`)].filter((row) => {
        const { left, top, width, height } = row.getBoundingClientRect();
        const place = onPage({ x: left, y: top });
        return touches(box, { left: place.x, top: place.y, right: place.x + width, bottom: place.y + height });
      });
      latest.current?.(framed.map((row) => row.getAttribute(ROW)!), before);
    };
    const scroll = () => {
      element.scrollBy(scrollStep(now.x, screen.left, right), scrollStep(now.y, screen.top, bottom));
      next = requestAnimationFrame(scroll);
    };
    const move = (moved: PointerEvent) => {
      if (moved.buttons === 0) return stop();
      now = { x: moved.clientX, y: moved.clientY };
      if (!drawing) {
        if (Math.hypot(now.x - first.x, now.y - first.y) < STILL) return;
        drawing = true;
        next = requestAnimationFrame(scroll);
        // Also when the wheel is turned meanwhile.
        element.addEventListener('scroll', draw);
      }
      draw();
    };
    const stop = () => {
      cancelAnimationFrame(next);
      element.removeEventListener('scroll', draw);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('blur', stop);
      end.current = undefined;
      setFrame(undefined);
    };
    const release = () => {
      stop();
      if (drawing) {
        // Letting go is a click as well, which would choose only the row under the mouse.
        const swallow = (click: Event) => {
          click.preventDefault();
          click.stopPropagation();
        };
        window.addEventListener('click', swallow, true);
        setTimeout(() => window.removeEventListener('click', swallow, true));
      } else if (onNothing && !adds) latest.current?.([], []);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('blur', stop);
    end.current = stop;
  };

  return { frame, press: onDraw && press };
}
