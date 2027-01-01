import { type ReactNode, useRef, useState } from 'react';

import { Icon } from '../Icon';
import { ViewSwitch } from '../ViewSwitch';
import { FilterWindow } from './FilterWindow';
import css from './List.module.css';
import { type Column, type Level, counts } from './look';
import { useList } from './useList';

export type ListView = 'grid' | 'table';

export interface ListColumn<Row> extends Column<Row> {
  /** How wide it is in the table, as in a CSS grid. */
  width: string;
  /** What stands in the table, where that is not the text. */
  cell?: (row: Row) => ReactNode;
  /** Aligned to the right, as numbers are. */
  end?: boolean;
  /** Has a button beside the search in the grid. */
  button?: boolean;
}

interface ListProps<Row> {
  /** What the rows are, in plural and small letters: "pictures". */
  what: string;
  /** Both of these stay the same between redraws, or the list is searched again each time. */
  rows: readonly Row[];
  columns: readonly ListColumn<Row>[];
  idOf: (row: Row) => string;
  /** The order it opens in. */
  start: Level[];
  view: ListView;
  /** Missing where there is only one view. */
  onView?: (view: ListView) => void;
  /** The picture that stands first in a row and on top of a tile. */
  picture: (row: Row) => ReactNode;
  /** The words of a tile. */
  tile: (row: Row) => ReactNode;
  chosen?: string;
  onChoose: (id: string) => void;
  /** What is not part of the list yet and stands before it, such as what is being uploaded. */
  before?: ReactNode;
  /** Said while there is nothing at all. */
  empty: ReactNode;
}

/** Every list of the studio: search, filters and order work the same everywhere. */
export function List<Row>(props: ListProps<Row>) {
  const { what, columns, idOf, view, onView, picture, tile, chosen, onChoose, before } = props;
  const list = useList(props.rows, columns, idOf, props.start);
  const [open, setOpen] = useState<{ key: string; button: HTMLElement }>();
  const opened = columns.find(({ key }) => key === open?.key);
  const scroller = useRef<HTMLDivElement>(null);

  const toggle = (key: string, button: HTMLElement) =>
    setOpen((now) => (now?.key === key ? undefined : { key, button }));
  const textOf = ({ text, values }: ListColumn<Row>, row: Row) => (text ? text(row) : values(row).join(', '));
  const table = view === 'table';
  const grid = { gridTemplateColumns: `72px ${columns.map(({ width }) => width).join(' ')}` };
  const rowProps = (row: Row) => ({
    type: 'button' as const,
    'aria-pressed': idOf(row) === chosen,
    onClick: () => onChoose(idOf(row)),
  });

  return (
    <div className={css.list}>
      <div className={css.tools}>
        <label className={css.search}>
          <Icon name="search" />
          <input
            type="text"
            aria-label={`Search ${what}`}
            placeholder="Search…"
            autoComplete="off"
            value={list.search}
            onChange={({ target }) => list.setSearch(target.value)}
          />
        </label>
        {!table && (
          <div className={css.buttons}>
            {columns
              .filter(({ button }) => button)
              .map(({ key, name }) => (
                <button
                  key={key}
                  type="button"
                  className={`${css.button} ${counts(list.filters[key]) ? css.on : ''}`}
                  aria-haspopup="dialog"
                  aria-expanded={open?.key === key}
                  onClick={({ currentTarget }) => toggle(key, currentTarget)}
                >
                  <Icon name="funnel" size={12} />
                  {name}
                </button>
              ))}
          </div>
        )}
        {list.narrowed && (
          <button type="button" className={css.reset} onClick={list.reset}>
            Reset
          </button>
        )}
        {onView && (
          <ViewSwitch
            name="View"
            views={[
              { view: 'grid', icon: 'covers', label: 'Grid' },
              { view: 'table', icon: 'list', label: 'Table' },
            ]}
            chosen={view}
            onChoose={(next) => {
              setOpen(undefined);
              onView(next);
            }}
          />
        )}
      </div>
      <div className={css.scroll} ref={scroller}>
        {table && (
          <div className={css.headings} style={grid}>
            <span />
            {columns.map((column) => (
              <Heading
                key={column.key}
                column={column}
                levels={list.stale ? [] : list.levels}
                stale={list.stale && list.levels.some(({ key }) => key === column.key)}
                filtered={counts(list.filters[column.key])}
                open={open?.key === column.key}
                onFilter={(button) => toggle(column.key, button)}
                onSort={(more) => list.sortBy(column.key, more)}
              />
            ))}
          </div>
        )}
        <div className={table ? css.rows : css.tiles}>
          {before}
          {list.rows.map((row) =>
            table ? (
              <button key={idOf(row)} {...rowProps(row)} className={css.row} style={grid}>
                <span className={css.small}>{picture(row)}</span>
                {columns.map((column) => (
                  <span key={column.key} className={`${css.cell} ${column.end ? css.end : ''}`}>
                    {column.cell ? column.cell(row) : textOf(column, row)}
                  </span>
                ))}
              </button>
            ) : (
              <button key={idOf(row)} {...rowProps(row)} className={css.tile}>
                <span className={css.large}>{picture(row)}</span>
                {tile(row)}
              </button>
            ),
          )}
        </div>
        {list.rows.length === 0 && (list.narrowed || !before) && (
          <div className={css.none}>
            {list.narrowed ? `No ${what} match the current filters.` : props.empty}
          </div>
        )}
      </div>
      {open && opened && (
        <FilterWindow
          key={open.key}
          column={opened}
          button={open.button}
          offered={list.offered.get(open.key) ?? []}
          filter={list.filters[open.key]}
          onFilter={(filter) => list.setFilter(open.key, filter)}
          onClose={() => setOpen(undefined)}
        />
      )}
    </div>
  );
}

interface HeadingProps<Row> {
  column: ListColumn<Row>;
  levels: Level[];
  stale: boolean;
  filtered: boolean;
  open: boolean;
  onFilter: (button: HTMLElement) => void;
  onSort: (more: boolean) => void;
}

function Heading<Row>({ column, levels, stale, filtered, open, onFilter, onSort }: HeadingProps<Row>) {
  const { key, name, end } = column;
  const at = levels.findIndex((level) => level.key === key);
  const level = levels[at];
  const direction = level && (level.down ? 'down' : 'up');
  return (
    <div className={`${css.heading} ${end ? css.end : ''}`}>
      <button
        type="button"
        className={`${css.funnel} ${filtered ? css.on : ''}`}
        aria-label={`Filter ${name.toLowerCase()}`}
        title={`Filter ${name.toLowerCase()}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={({ currentTarget }) => onFilter(currentTarget)}
      >
        <Icon name="funnel" size={12} />
      </button>
      <button
        type="button"
        className={`${css.sort} ${level ? css.sorted : ''}`}
        aria-label={`Sort by ${name.toLowerCase()}${direction ? `, now ${direction}` : ''}`}
        title={
          stale
            ? 'No longer in this order. Click to sort by it again.'
            : 'Sort. Ctrl-click adds another sort level.'
        }
        onClick={(event) => onSort(event.ctrlKey || event.metaKey)}
      >
        {name}
        <Icon name={direction ?? 'more'} size={11} />
        {level && levels.length > 1 && <small>{at + 1}</small>}
      </button>
    </div>
  );
}
