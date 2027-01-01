import { Icon } from '../parts/Icon';
import { Window } from '../parts/Window';
import css from './WindowList.module.css';

interface MusicWindowProps {
  continues: boolean;
  /** The music before this one, which would go on. The first music has none and can only be new. */
  earlier: string | undefined;
  onPick: (continues: boolean) => void;
  onClose: () => void;
}

/** Asks whether other music starts at a row, or the earlier one goes on. */
export function MusicWindow({ continues, earlier, onPick, onClose }: MusicWindowProps) {
  const choices = [
    { value: false, name: 'New', note: earlier === undefined ? 'Music starts here' : 'Other music starts here' },
    ...(earlier === undefined
      ? []
      : [{ value: true, name: 'Continues', note: `${earlier || 'The same music'} goes on` }]),
  ];
  return (
    <Window title="What does the music do?" onClose={onClose}>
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
