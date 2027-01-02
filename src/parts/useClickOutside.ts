import { type RefObject, useEffect } from 'react';

/** What opens inside a window and closes by itself first: a filter, or the menu of the right mouse button. */
export const POPUPS = '[role="menu"], [role="dialog"]';

/** Closes a window when the dimmed part around it is clicked. */
export function useClickOutside(dialog: RefObject<HTMLDialogElement | null>, on = true) {
  useEffect(() => {
    if (!on) return;
    const outside = ({ target, clientX, clientY }: MouseEvent) => {
      const element = dialog.current;
      // Only the window on top, and not the one behind it.
      if (!element || [...document.querySelectorAll('dialog[open]')].at(-1) !== element) return false;
      if (target !== element && element.contains(target as Node)) return false;
      // The dimmed part and the edge of the window itself both belong to the same element.
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return clientX < left || clientX > right || clientY < top || clientY > bottom;
    };
    // Pressed outside as well: a drag that began inside, or the click that opened it, is not one.
    let pressed = false;
    const press = (event: PointerEvent) => {
      pressed = outside(event) && !dialog.current?.querySelector(POPUPS);
    };
    const click = (event: MouseEvent) => {
      // The second of a double click that opened it is not one either. Closed by the browser, it gives the
      // cursor back to the words behind it.
      if (pressed && outside(event) && event.detail < 2) dialog.current?.close();
      pressed = false;
    };
    // Heard first, while what is open inside still is.
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('click', click);
    return () => {
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('click', click);
    };
  }, [dialog, on]);
}
