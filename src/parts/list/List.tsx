import { Fragment, type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';

import { usePhone } from '../../lib/usePhone';
import { ContextMenu, type MenuItem } from '../ContextMenu';
import { Icon } from '../Icon';
import { ViewSwitch } from '../ViewSwitch';
import { FilterSheet } from './FilterSheet';
import { FilterWindow } from './FilterWindow';
import css from './List.module.css';
import { type Column, type Filters, type Level, canGroup, counts, select } from './look';
import { ROW, useLasso } from './useLasso';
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
  /** For a phone: the rows of the table have no columns, but the words of a tile. Only one can be chosen. */
  compact?: boolean;
  /** Missing where there is only one view. */
  onView?: (view: ListView) => void;
  /** The picture that stands first in a row and on top of a tile. */
  picture: (row: Row) => ReactNode;
  /** The words of a tile. */
  tile: (row: Row) => ReactNode;
  chosen: readonly string[];
  onChoose: (ids: string[]) => void;
  /** More than one can be chosen: with its tick box or Ctrl one by one, with Shift a run, or with a frame. */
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
  const { what, columns, idOf, view, compact = false, onView, picture, tile, chosen, onChoose } = props;
  const { several = false, menu, before } = props;
  const list = useList(props.rows, columns, idOf, props.start, props.startFilters);
  const [open, setOpen] = useState<{ key: string; button: HTMLElement }>();
  const [sheet, setSheet] = useState(false);
  const opened = columns.find(({ key }) => key === open?.key);
  const scroller = useRef<HTMLDivElement>(null);

  const toggle = (key: string, button: HTMLElement) =>
    setOpen((now) => (now?.key === key ? undefined : { key, button }));
  const textOf = ({ text, values }: ListColumn<Row>, row: Row) => (text ? text(row) : values(row).join(', '));
  const table = view === 'table' && !compact;
  // A phone on its side is wider than that.
  const phone = usePhone() || compact;
  // It does not come back by itself when the window gets narrow again.
  if (sheet && !phone) setSheet(false);
  const slim = view === 'table' && compact;
  const grid = { gridTemplateColumns: `${several ? '16px ' : ''}72px ${columns.map(({ width }) => width).join(' ')}` };
  /** The place that was clicked last, where a run with Shift begins. */
  const [since, setSince] = useState(() => (chosen[0] === undefined ? undefined : { id: chosen[0], place: chosen[0] }));
  const [menuAt, setMenuAt] = useState<{ at: { x: number; y: number }; ids: string[] }>();
  const allFolded = list.groups?.every(({ folded }) => folded);
  const shown = list.rows.map(idOf);
  /** A row can stand in several groups, so its `id` alone does not tell its place. */
  const placeOf = (id: string, group?: string) => (group === undefined ? id : `${group}\n${id}`);
  const places = list.groups
    ? list.groups.flatMap(({ value, rows, folded }) =>
        folded ? [] : rows.map((row) => ({ id: idOf(row), place: placeOf(idOf(row), value) })),
      )
    : shown.map((id) => ({ id, place: id }));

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

  const choose = (id: string, place: string, event: MouseEvent, adds = false) => {
    const ctrl = several && (adds || event.ctrlKey || event.metaKey);
    const shift = several && event.shiftKey;
    const begun = places.find((one) => one.place === since?.place) ?? places.find((one) => one.id === since?.id);
    if (shift && begun) {
      const shown = places.map((one) => one.place);
      const run = select(place, { shown, chosen: [], ctrl: false, since: begun.place });
      const ids = places.filter((one) => run.includes(one.place)).map((one) => one.id);
      onChoose([...new Set([...(ctrl ? chosen : []), ...ids])]);
    } else {
      onChoose(select(id, { shown, chosen, ctrl }));
      setSince({ id, place });
    }
  };
  const drawn = (framed: string[], before: readonly string[]) => {
    const rows = places.filter(({ place }) => framed.includes(place));
    onChoose([...new Set([...before, ...rows.map(({ id }) => id)])]);
    if (rows[0]) setSince(rows[0]);
  };
  const lasso = useLasso(scroller, chosen, several ? drawn : undefined);
  const rowProps = (row: Row, group?: string) => ({
    type: 'button' as const,
    'aria-pressed': chosen.includes(idOf(row)),
    onClick: (event: MouseEvent) => choose(idOf(row), placeOf(idOf(row), group), event),
  });
  const placeProps = (row: Row, group?: string) => ({
    [ROW]: placeOf(idOf(row), group),
    onContextMenu:
      menu &&
      ((event: MouseEvent) => {
        event.preventDefault();
        const id = idOf(row);
        const ids = chosen.includes(id) ? [...chosen] : [id];
        if (!chosen.includes(id)) {
          onChoose(ids);
          setSince({ id, place: placeOf(id, group) });
        }
        // The key for it on the keyboard has no place of its own.
        const { left, bottom } = event.currentTarget.getBoundingClientRect();
        const byMouse = event.clientX !== 0 || event.clientY !== 0;
        setMenuAt({ at: byMouse ? { x: event.clientX, y: event.clientY } : { x: left, y: bottom }, ids });
      }),
  });
  /** Whether all of these are chosen, or some. */
  const ticked = (ids: string[]) =>
    ids.length > 0 && ids.every((id) => chosen.includes(id)) ? true : ids.some((id) => chosen.includes(id)) && 'mixed';
  const tick = (row: Row, group?: string) =>
    several && (
      <Tick
        className={css.tick}
        name={`Choose ${textOf(columns[0]!, row)}`}
        ticked={chosen.includes(idOf(row))}
        onClick={(event) => choose(idOf(row), placeOf(idOf(row), group), event, true)}
      />
    );
  const one = (row: Row, group?: string) =>
    table ? (
      <div key={idOf(row)} {...placeProps(row, group)} className={css.line}>
        <button {...rowProps(row, group)} className={css.row} style={grid}>
          {several && <span />}
          <span className={css.small}>{picture(row)}</span>
          {columns.map((column) => (
            <span key={column.key} className={`${css.cell} ${column.end ? css.end : ''}`}>
              {column.cell ? column.cell(row) : textOf(column, row)}
            </span>
          ))}
        </button>
        {tick(row, group)}
      </div>
    ) : (
      <div key={idOf(row)} {...placeProps(row, group)} className={css.place}>
        <button {...rowProps(row, group)} className={slim ? css.slim : css.tile}>
          <span className={slim ? css.small : css.large}>{picture(row)}</span>
          <span className={css.words}>{tile(row)}</span>
        </button>
        {tick(row, group)}
      </div>
    );
  /** Chooses a whole group as well, or none of it. */
  const chooseGroup = (ids: string[]) =>
    onChoose(
      ticked(ids) === true ? chosen.filter((id) => !ids.includes(id)) : [...new Set([...chosen, ...ids])],
    );
  const groupable = columns.filter(canGroup);
  const items = menuAt && menu ? menu(menuAt.ids) : [];

  /** How many filters are on, and the grouping. */
  const on = columns.filter(({ key }) => counts(list.filters[key])).length + Number(list.groupBy !== undefined);
  const tools = {
    fold: list.groups && list.groups.length > 0 && (
      <button
        type="button"
        className={css.foldAll}
        aria-label={allFolded ? 'Expand all' : 'Collapse all'}
        title={allFolded ? 'Expand all' : 'Collapse all'}
        onClick={() => list.foldAll(allFolded ? [] : list.groups!.map(({ value }) => value))}
      >
        <Icon name={allFolded ? 'expandAll' : 'collapseAll'} />
      </button>
    ),
    search: (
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
    ),
    filters: !table && (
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
    ),
    by: groupable.length > 0 && (
      <label className={`${css.button} ${css.by} ${list.groupBy ? css.on : ''}`}>
        {list.groupBy ? `Group by: ${list.groupBy.name}` : 'Group by'}
        <Icon name="more" size={12} />
        <select
          aria-label="Group by"
          value={list.groupBy?.key ?? ''}
          onChange={({ target }) => list.group(target.value || undefined)}
        >
          <option value="">None</option>
          {groupable.map(({ key, name }) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
    ),
    sheet: (
      <button
        type="button"
        className={`${css.button} ${on > 0 ? css.on : ''}`}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(undefined);
          setSheet(true);
        }}
      >
        <Icon name="funnel" size={12} />
        Filter{on > 0 && ` ${on}`}
      </button>
    ),
    reset: list.changed && (
      <button type="button" className={css.reset} onClick={list.reset}>
        Reset
      </button>
    ),
    view: onView && (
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
    ),
  };
  /** On a phone what narrows the list, and groups it, is behind one button. */
  const order = phone
    ? (['fold', 'search', 'sheet', 'view'] as const)
    : (['fold', 'search', 'filters', 'by', 'reset', 'view'] as const);
  return (
    <div className={`${css.list} ${phone ? css.phone : ''}`}>
      <div className={css.tools}>
        {order.map((key) => (
          <Fragment key={key}>{tools[key]}</Fragment>
        ))}
      </div>
      <div className={`${css.scroll} ${several ? css.several : ''}`} ref={scroller} onPointerDown={lasso.press}>
        {table && (
          <div className={css.headings} style={grid} onPointerDown={(event) => event.stopPropagation()}>
            {several && (
              <Tick
                name={`Choose all ${what}`}
                ticked={ticked(shown)}
                onClick={() => onChoose(ticked(shown) === true ? [] : shown)}
              />
            )}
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
        <div className={table ? css.rows : slim ? '' : css.tiles}>
          {before}
          {list.groups
            ? list.groups.map(({ value, name, rows, folded }) => (
                <Fragment key={value}>
                  <div className={css.group}>
                    <button type="button" aria-expanded={!folded} onClick={() => list.fold(value)}>
                      {several && <i />}
                      <Icon name={folded ? 'forward' : 'more'} size={12} />
                      <b>{name}</b>
                      <span>{rows.length}</span>
                    </button>
                    {several && (
                      <Tick
                        className={css.tick}
                        name={`Choose all in ${name}`}
                        ticked={ticked(rows.map(idOf))}
                        onClick={() => chooseGroup(rows.map(idOf))}
                      />
                    )}
                  </div>
                  {!folded && rows.map((row) => one(row, value))}
                </Fragment>
              ))
            : list.rows.map((row) => one(row))}
        </div>
        {list.rows.length === 0 && !before && (
          <div className={css.none}>
            {list.narrowed && props.rows.length > 0 ? `No ${what} match the current filters.` : props.empty}
          </div>
        )}
        {lasso.frame && (
          <div
            className={css.frame}
            style={{
              left: lasso.frame.left,
              top: lasso.frame.top,
              width: lasso.frame.right - lasso.frame.left,
              height: lasso.frame.bottom - lasso.frame.top,
            }}
          />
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
      {sheet && (
        <FilterSheet
          what={what}
          count={list.rows.length}
          filtered={columns.filter(({ free }) => !free)}
          columns={columns}
          filters={list.filters}
          offered={list.offered}
          onFilter={list.setFilter}
          groupBy={list.groupBy}
          onGroup={list.group}
          onReset={list.changed ? list.reset : undefined}
          onClose={() => setSheet(false)}
        />
      )}
      {menuAt && items.length > 0 && (
        <ContextMenu at={menuAt.at} items={items} onClose={() => setMenuAt(undefined)} />
      )}
    </div>
  );
}

interface TickProps {
  /** What it chooses, for who cannot see it. */
  name: string;
  ticked: boolean | 'mixed';
  className?: string;
  onClick: (event: MouseEvent) => void;
}

function Tick({ name, ticked, className = '', onClick }: TickProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={ticked}
      aria-label={name}
      className={`${css.box} ${className}`}
      onClick={onClick}
    >
      <span>{ticked && <Icon name={ticked === 'mixed' ? 'minus' : 'check'} size={11} />}</span>
    </button>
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
