import { type ReactNode, useEffect, useRef, useState } from 'react';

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

interface PageProps {
  name: string;
  title: string;
  /** Opened from another page, which it covers and leads back to. */
  inner?: boolean;
  onReset?: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** Each page is a window of its own, so that Back on a phone closes one at a time. */
function Page({ name, title, inner = false, onReset, onClose, children }: PageProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // The browser would start at the first button.
    element?.focus({ preventScroll: true });
    return () => element?.close();
  }, []);
  useClickOutside(dialog);
  return (
    <dialog
      ref={dialog}
      className={`${css.sheet} ${inner ? css.inner : ''}`}
      aria-label={name}
      tabIndex={-1}
      onClose={() => {
        if (!dialog.current?.open) onClose();
      }}
    >
      <div className={css.top}>
        {inner && (
          <button type="button" className={css.back} aria-label="All filters" onClick={() => dialog.current?.close()}>
            <Icon name="back" size={16} />
          </button>
        )}
        <h2>{title}</h2>
        {onReset && (
          <button type="button" className={css.reset} onClick={onReset}>
            Reset
          </button>
        )}
      </div>
      {children}
    </dialog>
  );
}

/** All filters of a list and its grouping, from the bottom of a phone. What is picked counts at once. */
export function FilterSheet<Row>(props: FilterSheetProps<Row>) {
  const { what, count, filtered, columns, filters, offered, onFilter, groupBy, onGroup, onReset, onClose } = props;
  const [key, setKey] = useState<string>();
  const column = filtered.find((one) => one.key === key);
  const groupable = columns.filter(canGroup);
  const end = (
    <div className={css.end}>
      <Button main onClick={onClose}>
        Show {what} · {count}
      </Button>
    </div>
  );

  return (
    <Page name="Filter" title="Filter" onReset={onReset} onClose={onClose}>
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
      {end}
      {column && (
        <Page
          name={`Filter ${column.name.toLowerCase()}`}
          title={column.name}
          inner
          onClose={() => setKey(undefined)}
        >
          <FilterWindow
            column={column}
            offered={offered.get(column.key) ?? []}
            filter={filters[column.key]}
            onFilter={(filter) => onFilter(column.key, filter)}
          />
          {end}
        </Page>
      )}
    </Page>
  );
}
