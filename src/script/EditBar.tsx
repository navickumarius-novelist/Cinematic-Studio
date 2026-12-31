import { useState } from 'react';

import { Button } from '../parts/Button';
import { Icon, type IconName } from '../parts/Icon';
import type { Addable } from './edit';
import css from './EditBar.module.css';

const addables: { kind: Addable; name: string }[] = [
  { kind: 'line', name: 'Line' },
  { kind: 'pause', name: 'No speech' },
  { kind: 'picture', name: 'Picture' },
  { kind: 'chapter', name: 'Chapter' },
  { kind: 'music', name: 'Music' },
  { kind: 'ambience', name: 'Ambience' },
  { kind: 'effect', name: 'Effect' },
];

interface EditBarProps {
  onAdd: (kind: Addable) => void;
  /** Missing where the row cannot go, or cannot be removed. */
  onUp?: () => void;
  onDown?: () => void;
  onRemove?: () => void;
  onDone: () => void;
}

/** What can be done with the open row. It stands right above the keyboard. */
export function EditBar({ onAdd, onUp, onDown, onRemove, onDone }: EditBarProps) {
  const [choosing, setChoosing] = useState(false);
  const button = (icon: IconName, name: string, onClick?: () => void) => (
    <button type="button" aria-label={name} disabled={!onClick} onClick={onClick}>
      <Icon name={icon} size={18} />
    </button>
  );
  return (
    <div
      className={css.bar}
      role="toolbar"
      aria-label="Edit the row"
      // The words keep the cursor, so the keyboard stays open.
      onMouseDown={(event) => event.preventDefault()}
    >
      <button
        type="button"
        aria-label="Add below"
        aria-expanded={choosing}
        onClick={() => setChoosing(!choosing)}
      >
        <Icon name="plus" size={18} />
      </button>
      {button('up', 'Move up', onUp)}
      {button('down', 'Move down', onDown)}
      {button('remove', 'Remove', onRemove)}
      <Button main className={css.done} onClick={onDone}>
        Done
      </Button>
      {choosing && (
        <div className={css.menu}>
          {addables.map(({ kind, name }) => (
            <button
              key={kind}
              type="button"
              onClick={() => {
                setChoosing(false);
                onAdd(kind);
              }}
            >
              <span className={`${css.swatch} ${css[kind]}`} />
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
