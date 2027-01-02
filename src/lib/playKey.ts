import { useEffect, useLayoutEffect, useRef } from 'react';

/** Here the space bar writes or chooses something. */
const OTHERS = 'input, textarea, select, dialog, [role="menu"], [role="dialog"], [contenteditable="true"]';

/** Marks where the space bar always plays, also on a button. Enter still presses that. */
export const PLAYS = 'data-plays';

/** Plays and pauses with the space bar. `onPlay` is missing while it cannot be played. */
export function usePlayKey(onPlay: (() => void) | undefined) {
  const latest = useRef(onPlay);
  useLayoutEffect(() => {
    latest.current = onPlay;
  });
  useEffect(() => {
    let taken = false;
    /** Whether somebody went to where they are with the Tab key. `:focus-visible` is also true after some clicks. */
    let tabbed = false;
    const onPointer = () => void (tabbed = false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Tab') tabbed = true;
      if (event.key !== ' ' || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const on = event.target instanceof Element ? event.target : undefined;
      if (on?.closest(OTHERS) || document.querySelector('dialog[open]')) return;
      // Somebody who goes from button to button with the keyboard presses them with it. After a click it only stayed there.
      if (tabbed && on?.closest('button, a') && !on.closest(`[${PLAYS}]`)) return;
      if (!latest.current && !taken) return;
      // The page would scroll, or the button that was clicked last would be pressed again.
      event.preventDefault();
      taken = true;
      if (!event.repeat) latest.current?.();
    };
    const onUp = (event: KeyboardEvent) => {
      if (event.key !== ' ' || !taken) return;
      taken = false;
      event.preventDefault();
    };
    // Its release can happen in another window.
    const onBlur = () => void (taken = false);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
    };
  }, []);
}
