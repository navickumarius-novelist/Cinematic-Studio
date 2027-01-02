import { type ReactNode, useLayoutEffect, useRef } from 'react';

import { EDITS } from '../lib/undoKey';
import css from './LargeWindow.module.css';
import { useClickOutside } from './useClickOutside';

interface LargeWindowProps {
  name: string;
  /** Fills the screen of a phone. */
  whole?: boolean;
  /** Something in it may be in the middle of being written, and gets the cursor. */
  written?: boolean;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}

/** A window in the middle over the dimmed editor, in which the cinematic itself is edited. A click outside closes it. */
export function LargeWindow({ name, whole = false, written = false, className = '', onClose, children }: LargeWindowProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // The browser would start at the first button.
    ((written && element?.querySelector('textarea')) || element)?.focus({ preventScroll: true });
    return () => element?.close();
  }, [written]);
  useClickOutside(dialog);
  return (
    <dialog
      ref={dialog}
      className={`${css.window} ${whole ? css.whole : ''} ${className}`}
      aria-label={name}
      tabIndex={-1}
      {...{ [EDITS]: '' }}
      // Escape closes it in the browser first. A close announced after it was shown again does not count.
      onClose={() => {
        if (!dialog.current?.open) onClose();
      }}
    >
      {children}
    </dialog>
  );
}
