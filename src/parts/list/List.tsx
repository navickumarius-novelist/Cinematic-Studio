import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';

import { ContextMenu, type MenuItem } from '../ContextMenu';
import { Icon } from '../Icon';
import { ViewSwitch } from '../ViewSwitch';
import { FilterWindow } from './FilterWindow';
import css from './List.module.css';
import { type Column, type Filters, type Level, counts, select } from './look';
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
  /** The filters it opens with. Reset takes them off as well. */
  startFilters?: Filters;
  view: ListView;
  /** Missing where there is only one view. */
  onView?: (view: ListView) => void;
  /** The picture that stands first in a row and on top of a tile. */
  picture: (row: Row) => ReactNode;
  /** The words of a tile. */
  tile: (row: Row) => ReactNode;
  chosen: readonly string[];
  onChoose: (ids: string[]) => void;
  /** More than one can be chosen: with Ctrl one by one, with Shift a run. */
  several?: boolean;
  /** What the right mouse button offers for the chosen ones. */
  menu?: (ids: string[]) => MenuItem[];
  /** What is not part of the list yet and stands before it, such as what is being uploaded. */
  before?: ReactNode;
  /** Said while there is nothing at all. */
  empty: ReactNode;
}

/** Every list of the studio: search, filters and order work the same everywhere. */
export function List<Row>(props: ListProps<Row>) {
  const { what, columns, idOf, view, onView, picture, tile, chosen, onChoose, several = false, menu, before } = props;
  const list = useList(props.rows, columns, idOf, props.start, props.startFilters);
  const [open, setOpen] = useState<{ key: string; button: HTMLElement }>();
  const opened = columns.find(({ key }) => key === open?.key);
  const scroller = useRef<HTMLDivElement>(null);

  const toggle = (key: string, button: HTMLElement) =>
    setOpen((now) => (now?.key === key ? undefined : { key, button }));
  const textOf = ({ text, values }: ListColumn<Row>, row: Row) => (text ? text(row) : values(row).join(', '));
  const table = view === 'table';
  const grid = { gridTemplateColumns: `72px ${columns.map(({ width }) => width).join(' ')}` };
  /** The row that was clicked last, where a run with Shift begins. */
  const [since, setSince] = useState(chosen[0]);
  const [menuAt, setMenuAt] = useState<{ at: { x: number; y: number }; ids: string[] }>();
  const shown = list.rows.map(idOf);

  // What a filter hides is no longer chosen, or it could be removed without being seen.
  // One that was picked for a purpose stays picked, and so does one that an edit takes out of the list,
  // such as a prompt that is being written.
  const question = useRef(list.question);
  useEffect(() => {
    if (question.current === list.question) return;
    question.current = list.question;
    if (!several) return;
    const left = chosen.filter((id) => shown.includes(id));
    if (left.length < chosen.length) onChoose(left);
  });

  const choose = (id: string, event: MouseEvent) => {
    const ctrl = several && (event.ctrlKey || event.metaKey);
    const shift = several && event.shiftKey;
    onChoose(select(id, { shown, chosen, ctrl, since: shift ? since : undefined }));
    if (!shift || since === undefined || !shown.includes(since)) setSince(id);
  };
  const rowProps = (row: Row) => ({
    type: 'button' as const,
    'aria-pressed': chosen.includes(idOf(row)),
    onClick: (event: MouseEvent) => choose(idOf(row), event),
    onContextMenu:
      menu &&
      ((event: MouseEvent) => {
        event.preventDefault();
        const id = idOf(row);
        const ids = chosen.includes(id) ? [...chosen] : [id];
        if (!chosen.includes(id)) {
          onChoose(ids);
          setSince(id);
        }
        // The key for it on the keyboard has no place of its own.
        const { left, bottom } = event.currentTarget.getBoundingClientRect();
        const byMouse = event.clientX !== 0 || event.clientY !== 0;
        setMenuAt({ at: byMouse ? { x: event.clientX, y: event.clientY } : { x: left, y: bottom }, ids });
      }),
  });
  const items = menuAt && menu ? menu(menuAt.ids) : [];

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
              .filter(({ button, free }) => button && !free)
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
        {list.changed && (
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
        {list.rows.length === 0 && !before && (
          <div className={css.none}>
            {list.narrowed && props.rows.length > 0 ? `No ${what} match the current filters.` : props.empty}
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
      {menuAt && items.length > 0 && (
        <ContextMenu at={menuAt.at} items={items} onClose={() => setMenuAt(undefined)} />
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
  const { key, name, end, free } = column;
  const at = levels.findIndex((level) => level.key === key);
  const level = levels[at];
  const direction = level && (level.down ? 'down' : 'up');
  return (
    <div className={`${css.heading} ${end ? css.end : ''}`}>
      {!free && (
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
      )}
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
