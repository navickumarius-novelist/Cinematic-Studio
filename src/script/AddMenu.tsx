import { useEffect, useRef } from 'react';

import type { Addable } from './edit';
import css from './AddMenu.module.css';

const addables: { kind: Addable; name: string }[] = [
  { kind: 'line', name: 'Line' },
  { kind: 'pause', name: 'No speech' },
  { kind: 'picture', name: 'Picture' },
  { kind: 'music', name: 'Music' },
  { kind: 'ambience', name: 'Ambience' },
  { kind: 'effect', name: 'Effect' },
  { kind: 'chapter', name: 'Chapter' },
];

/** Its height on the computer, in pixels, to know whether it fits under the button. */
const HEIGHT = 240;

interface AddMenuProps {
  /** The button that opened it, to stand beside. Without one it stands in the corner of the screen. */
  beside?: DOMRect;
  onAdd: (kind: Addable) => void;
  onClose: () => void;
}

/** What to add. A tap beside it closes it. */
export function AddMenu({ beside, onAdd, onClose }: AddMenuProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const below = beside && beside.bottom + HEIGHT <= window.innerHeight;
  const place = beside && {
    right: window.innerWidth - beside.right,
    ...(below ? { top: beside.bottom + 2 } : { bottom: window.innerHeight - beside.top + 2 }),
  };

  return (
    <dialog
      ref={dialog}
      className={css.around}
      aria-label="Add below"
      // Escape, or Back on a phone. A close announced after it was shown again does not count.
      onClose={() => {
        if (!dialog.current?.open) onClose();
      }}
      onClick={({ target, currentTarget }) => target === currentTarget && onClose()}
    >
      <div className={`${css.menu} ${beside ? css.beside : ''}`} style={place}>
        {addables.map(({ kind, name }) => (
          <button key={kind} type="button" onClick={() => onAdd(kind)}>
            <span className={`${css.swatch} ${css[kind]}`} />
            {name}
          </button>
        ))}
      </div>
    </dialog>
  );
}
