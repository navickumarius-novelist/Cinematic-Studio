import { type MouseEvent, useLayoutEffect, useRef } from 'react';

import { Icon, type IconName } from '../parts/Icon';
import css from './Rows.module.css';
import { PLACE } from './useCarry';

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

export interface Tool {
  icon: IconName;
  name: string;
  /** Missing where it cannot be done now. */
  onClick?: (event: MouseEvent<HTMLElement>) => void;
}

/** Whether this is beside the words being written but in their row, where they keep the cursor. */
export function keepsCursor(target: EventTarget | null): boolean {
  const field = document.activeElement;
  return (
    field instanceof HTMLTextAreaElement &&
    target instanceof Node &&
    target !== field &&
    Boolean(field.closest(`[${PLACE}]`)?.contains(target))
  );
}

/** What can be done with the chosen row, in its corner. */
export function RowTools({ tools, small = false }: { tools: Tool[]; small?: boolean }) {
  return (
    <div
      className={css.tools}
      role="toolbar"
      aria-label="This row"
      // The words keep the cursor, so an open keyboard stays open.
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => event.stopPropagation()}
    >
      {tools.map(({ icon, name, onClick }) => (
        <button
          key={name}
          type="button"
          aria-label={name}
          title={small ? name : undefined}
          data-removes={icon === 'remove' || undefined}
          disabled={!onClick}
          onClick={onClick}
        >
          <Icon name={icon} size={small ? 13 : 18} />
        </button>
      ))}
    </div>
  );
}
