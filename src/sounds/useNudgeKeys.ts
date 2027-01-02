import { useEffect, useLayoutEffect, useRef } from 'react';

interface Nudge {
  onNudge: (direction: -1 | 1) => void;
  /** The key was let go. */
  onDone: () => void;
}

/** Here the arrow keys already do something else. */
const OTHERS = 'input, textarea, select, dialog, [role="slider"], [contenteditable="true"]';

/** Moves the chosen sound with the left and right arrow keys. `nudge` is missing while there is none. */
export function useNudgeKeys(nudge: Nudge | undefined) {
  const latest = useRef(nudge);
  useLayoutEffect(() => {
    latest.current = nudge;
  });
  useEffect(() => {
    let pressed = false;
    const done = () => {
      if (pressed) latest.current?.onDone();
      pressed = false;
    };
    const onKey = (event: KeyboardEvent) => {
      const direction = ({ ArrowLeft: -1, ArrowRight: 1 } as const)[event.key as 'ArrowLeft' | 'ArrowRight'];
      if (!direction || !latest.current || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if ((event.target instanceof Element && event.target.closest(OTHERS)) || document.querySelector('dialog[open]')) return;
      // The timeline would scroll.
      event.preventDefault();
      pressed = true;
      latest.current.onNudge(direction);
    };
    const onUp = ({ key }: KeyboardEvent) => {
      if (key === 'ArrowLeft' || key === 'ArrowRight') done();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', done);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', done);
    };
  }, []);
}
