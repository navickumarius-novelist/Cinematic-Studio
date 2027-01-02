import { type ReactNode, useLayoutEffect, useRef } from 'react';

import css from './Enlarged.module.css';

interface EnlargedProps {
  name: string;
  onClose: () => void;
  children: ReactNode;
}

/** A picture over everything else. Any click closes it, and so does Escape. */
export function Enlarged({ name, onClose, children }: EnlargedProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={css.enlarged}
      aria-label={name}
      tabIndex={-1}
      onClick={() => dialog.current?.close()}
      onClose={() => {
        if (!dialog.current?.open) onClose();
      }}
    >
      {children}
    </dialog>
  );
}
