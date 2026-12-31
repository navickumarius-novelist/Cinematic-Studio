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

interface AddMenuProps {
  onAdd: (kind: Addable) => void;
  onClose: () => void;
}

/** What to add. A tap beside it closes it. */
export function AddMenu({ onAdd, onClose }: AddMenuProps) {
  return (
    <div
      className={css.around}
      // The words keep the cursor, so an open keyboard stays open.
      onMouseDown={(event) => event.preventDefault()}
      onClick={({ target, currentTarget }) => target === currentTarget && onClose()}
    >
      <div className={css.menu} role="group" aria-label="Add below">
        {addables.map(({ kind, name }) => (
          <button key={kind} type="button" onClick={() => onAdd(kind)}>
            <span className={`${css.swatch} ${css[kind]}`} />
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
