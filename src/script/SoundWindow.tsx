import { Icon } from '../parts/Icon';
import { Window } from '../parts/Window';
import css from './WindowList.module.css';
import type { LongKind } from './script';

interface SoundWindowProps {
  kind: LongKind;
  continues: boolean;
  /** The one before it, which would go on. The first one has none and can only be new. */
  earlier: string | undefined;
  onPick: (continues: boolean) => void;
  onClose: () => void;
}

/** Asks whether other music or ambience starts at a row, or the earlier one goes on. */
export function SoundWindow({ kind, continues, earlier, onPick, onClose }: SoundWindowProps) {
  const starts = earlier === undefined ? kind[0]!.toUpperCase() + kind.slice(1) : `Other ${kind}`;
  const choices = [
    { value: false, name: 'New', note: `${starts} starts here` },
    ...(earlier === undefined
      ? []
      : [{ value: true, name: 'Continues', note: `${earlier || `The same ${kind}`} goes on` }]),
  ];
  return (
    <Window title={`What does the ${kind} do?`} onClose={onClose}>
      <div className={css.list}>
        {choices.map(({ value, name, note }) => (
          <button
            key={name}
            type="button"
            aria-current={value === continues || undefined}
            onClick={() => onPick(value)}
          >
            <span className={css.name}>
              {name}
              <span className={css.note}>{note}</span>
            </span>
            {value === continues && <Icon name="check" size={16} />}
          </button>
        ))}
      </div>
    </Window>
  );
}
