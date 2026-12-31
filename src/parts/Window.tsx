import { type ReactNode, useEffect, useId, useRef } from 'react';

import { Icon } from './Icon';
import css from './Window.module.css';

interface WindowProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** A window over the main area. The side menu stays as it is. */
export function Window({ title, onClose, children }: WindowProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // The browser would start at the close button.
    element?.querySelector('input')?.focus();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={css.window}
      aria-labelledby={titleId}
      // The browser closes it on Escape by itself; the studio decides instead.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className={css.top}>
        <h2 id={titleId}>{title}</h2>
        <button type="button" className={css.close} aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className={css.content}>{children}</div>
    </dialog>
  );
}
