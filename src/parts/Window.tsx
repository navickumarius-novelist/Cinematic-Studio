import { type ReactNode, useEffect, useId, useRef } from 'react';

import { CloseButton } from './CloseButton';
import css from './Window.module.css';
import { useClickOutside } from './useClickOutside';

interface WindowProps {
  title: string;
  onClose: () => void;
  /** Something is typed in it, so a click outside does not close it and lose that. */
  typed?: boolean;
  /** Room for a table. */
  wide?: boolean;
  children: ReactNode;
}

/** A window over the main area. The side menu stays as it is. A click outside closes it. */
export function Window({ title, onClose, typed = false, wide = false, children }: WindowProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // The browser would start at the close button.
    element?.querySelector('input')?.focus();
    return () => element?.close();
  }, []);

  useClickOutside(dialog, !typed);

  return (
    <dialog
      ref={dialog}
      className={`${css.window} ${wide ? css.wide : ''}`}
      aria-labelledby={titleId}
      // Escape, or Back on a phone, closes it in the browser first (in full screen, Back leaves that
      // before it closes the window). An older close that is only
      // announced after the window was shown again does not count.
      onClose={() => {
        if (!dialog.current?.open) onClose();
      }}
    >
      <div className={css.top}>
        <h2 id={titleId}>{title}</h2>
        <CloseButton onClose={() => dialog.current?.close()} />
      </div>
      <div className={css.content}>{children}</div>
    </dialog>
  );
}
