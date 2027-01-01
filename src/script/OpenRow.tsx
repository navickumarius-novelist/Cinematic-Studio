import { useLayoutEffect, useRef } from 'react';

import { Icon, type IconName } from '../parts/Icon';
import css from './PhoneScript.module.css';

/** Where the cursor goes when a row opens: a place in its words. Missing means the end. */
export type Cursor = { at?: number };

interface WordsFieldProps {
  value: string;
  hint: string;
  cursor: Cursor;
  /** A title is one line. */
  single?: boolean;
  onChange: (value: string) => void;
}

/** The words of the open row, written where they stand. */
export function WordsField({ value, hint, cursor, single = false, onChange }: WordsFieldProps) {
  const field = useRef<HTMLTextAreaElement>(null);

  // A new `cursor` stands for another row, or for one gone back to: then the keyboard has to open.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    const at = cursor.at ?? element.value.length;
    element.focus({ preventScroll: true });
    element.setSelectionRange(at, at);
  }, [cursor]);

  return (
    <textarea
      ref={field}
      className={css.field}
      rows={1}
      aria-label={hint}
      placeholder={hint}
      value={value}
      onChange={({ target }) =>
        onChange(single ? target.value.replace(/\s*\n\s*/g, ' ') : target.value)
      }
    />
  );
}

interface RowToolsProps {
  writing: boolean;
  /** Missing where the words are not written here. */
  onWrite?: () => void;
  onAdd: () => void;
  /** Missing where the row cannot be removed. */
  onRemove?: () => void;
}

/** What can be done with the chosen row, in its corner. */
export function RowTools({ writing, onWrite, onAdd, onRemove }: RowToolsProps) {
  const button = (icon: IconName, name: string, onClick: () => void) => (
    <button type="button" aria-label={name} data-removes={icon === 'remove' || undefined} onClick={onClick}>
      <Icon name={icon} size={18} />
    </button>
  );
  return (
    <div
      className={css.tools}
      role="toolbar"
      aria-label="This row"
      // The words keep the cursor, so an open keyboard stays open.
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => event.stopPropagation()}
    >
      {onWrite && (writing ? button('check', 'Done writing', onWrite) : button('edit', 'Write', onWrite))}
      {button('plus', 'Add below', onAdd)}
      {onRemove && button('remove', 'Remove', onRemove)}
    </div>
  );
}
