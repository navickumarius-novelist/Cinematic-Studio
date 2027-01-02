import { useEffect, useRef, useState } from 'react';

import { Button } from '../Button';
import { Icon } from '../Icon';
import { useClickOutside } from '../useClickOutside';
import css from './FilterSheet.module.css';
import { FilterWindow } from './FilterWindow';
import { type Column, type Filter, type Filters, canGroup, counts, filterText } from './look';

interface FilterSheetProps<Row> {
  /** What the rows are, in plural, and how many are left. */
  what: string;
  count: number;
  /** Those that have a filter here. */
  filtered: readonly Column<Row>[];
  columns: readonly Column<Row>[];
  filters: Filters;
  offered: Map<string, string[]>;
  onFilter: (key: string, filter: Filter | undefined) => void;
  groupBy?: Column<Row>;
  onGroup: (key: string | undefined) => void;
  /** Missing while there is nothing to take off. */
  onReset?: () => void;
  onClose: () => void;
}

/** All filters of a list and its grouping, from the bottom of a phone. What is picked counts at once. */
export function FilterSheet<Row>(props: FilterSheetProps<Row>) {
  const { what, count, filtered, columns, filters, offered, onFilter, groupBy, onGroup, onReset, onClose } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const [key, setKey] = useState<string>();
  const column = filtered.find((one) => one.key === key);
  const groupable = columns.filter(canGroup);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  // What was pressed is gone with the page it was on.
  useEffect(() => dialog.current?.focus({ preventScroll: true }), [key]);
  useClickOutside(dialog);

  return (
    <dialog
      ref={dialog}
      className={`${css.sheet} ${column ? css.tall : ''}`}
      aria-label={column ? `Filter ${column.name.toLowerCase()}` : 'Filter'}
      tabIndex={-1}
      // Escape, or Back on a phone, leads from one filter to all of them first.
      onCancel={(event) => {
        if (!column) return;
        event.preventDefault();
        setKey(undefined);
      }}
      onClose={() => {
        if (!dialog.current?.open) onClose();
      }}
    >
      <div className={css.top}>
        {column && (
          <button type="button" className={css.back} aria-label="All filters" onClick={() => setKey(undefined)}>
            <Icon name="back" size={16} />
          </button>
        )}
        <h2>{column ? column.name : 'Filter'}</h2>
        {!column && onReset && (
          <button type="button" className={css.reset} onClick={onReset}>
            Reset
          </button>
        )}
      </div>
      {column ? (
        <FilterWindow
          key={column.key}
          column={column}
          offered={offered.get(column.key) ?? []}
          filter={filters[column.key]}
          onFilter={(filter) => onFilter(column.key, filter)}
        />
      ) : (
        <div className={css.lines}>
          {filtered.map((one) => (
            <button
              key={one.key}
              type="button"
              className={`${css.line} ${counts(filters[one.key]) ? css.on : ''}`}
              onClick={() => setKey(one.key)}
            >
              <span>{one.name}</span>
              <b>{filterText(one, filters[one.key])}</b>
              <Icon name="forward" size={13} />
            </button>
          ))}
          {groupable.length > 0 && (
            <label className={`${css.line} ${groupBy ? css.on : ''}`}>
              <span>Group by</span>
              <b>{groupBy?.name ?? 'None'}</b>
              <Icon name="more" size={13} />
              <select
                aria-label="Group by"
                value={groupBy?.key ?? ''}
                onChange={({ target }) => onGroup(target.value || undefined)}
              >
                <option value="">None</option>
                {groupable.map((one) => (
                  <option key={one.key} value={one.key}>
                    {one.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      <div className={css.end}>
        <Button main onClick={() => dialog.current?.close()}>
          Show {what} · {count}
        </Button>
      </div>
    </dialog>
  );
}
