import { useEffect, useLayoutEffect, useRef } from 'react';

type Key = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

/** Ctrl+Z, or Cmd+Z on a Mac. */
export const isUndoKey = ({ key, ctrlKey, metaKey, shiftKey, altKey }: Key) =>
  (ctrlKey || metaKey) && !shiftKey && !altKey && key.toLowerCase() === 'z';

/**
 * Remembers what stood in the field that is being written in, to know whose Undo it is. While
 * something is typed there, the browser takes the words back bit by bit, and can also bring them
 * again. A field as it was leaves Undo to the cinematic.
 */
export class Typing {
  private before?: string;

  /** The field is entered, left, or what is in it was accepted. */
  settle() {
    this.before = undefined;
  }

  /** Called before the field changes. */
  write(value: string) {
    this.before ??= value;
  }

  isIn(value: string | undefined) {
    return this.before !== undefined && value !== undefined && value !== this.before;
  }
}

const fieldOf = (target: EventTarget | null) =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ? target : undefined;

/** Marks a window in which the cinematic itself is edited, so that Undo works there too. */
export const EDITS = 'data-edits';

/** Takes the last change back with the keyboard. `onUndo` is missing while there is nothing to undo. */
export function useUndoKey(onUndo: (() => void) | undefined) {
  const latest = useRef(onUndo);
  useLayoutEffect(() => {
    latest.current = onUndo;
  });

  useEffect(() => {
    const typing = new Typing();
    const settle = () => typing.settle();
    const onWrite = ({ target }: Event) => {
      const field = fieldOf(target);
      if (field) typing.write(field.value);
    };
    const onKey = (event: KeyboardEvent) => {
      const field = fieldOf(event.target);
      if (event.key === 'Enter' && field instanceof HTMLInputElement) typing.settle();
      if (!isUndoKey(event) || event.defaultPrevented || !latest.current) return;
      // Any other window over the editor has words of its own, and is not part of the cinematic yet.
      if (document.querySelector(`dialog[open]:not([${EDITS}])`) || typing.isIn(field?.value)) return;
      event.preventDefault();
      // A key that is held down would take back everything.
      if (event.repeat) return;
      typing.settle();
      latest.current();
    };
    window.addEventListener('focusin', settle);
    window.addEventListener('focusout', settle);
    window.addEventListener('beforeinput', onWrite);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('focusin', settle);
      window.removeEventListener('focusout', settle);
      window.removeEventListener('beforeinput', onWrite);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
}
