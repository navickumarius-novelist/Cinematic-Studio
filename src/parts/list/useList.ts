import { useMemo, useState } from 'react';

import { type Asked, type Column, type Filter, type Filters, type Level, clicked, dayOf, grouped, inOrder, see, sorted } from './look';

/** What is searched, filtered and ordered in one list, and what it shows. */
export function useList<Row>(
  all: readonly Row[],
  columns: readonly Column<Row>[],
  idOf: (row: Row) => string,
  start: Level[],
  startFilters: Filters = {},
) {
  const [asked, setAsked] = useState<Asked>({ search: '', filters: startFilters, levels: start });
  const [groupBy, setGroupBy] = useState<string>();
  const [folded, setFolded] = useState<readonly string[]>([]);
  const [today] = useState(() => dayOf(Date.now()));
  const { levels, search, filters } = asked;
  const seen = useMemo(() => see(all, columns, { search, filters }, today), [all, columns, search, filters, today]);

  // Editing a value never moves its row: only a click on a heading, or other rows, order it again.
  const members = seen.rows.map(idOf).sort().join();
  const arrange = () => ({ levels, members, ids: sorted(seen.rows, columns, levels).map(idOf) });
  const [kept, setKept] = useState(arrange);
  let order = kept;
  if (kept.levels !== levels || kept.members !== members) {
    order = arrange();
    setKept(order);
  }
  const places = new Map(order.ids.map((id, index) => [id, index]));
  const rows = [...seen.rows].sort((a, b) => places.get(idOf(a))! - places.get(idOf(b))!);
  const stale = !inOrder(rows, columns, levels);

  const column = columns.find(({ key }) => key === groupBy);
  const group = (key: string | undefined) => {
    setGroupBy(key);
    setFolded([]);
  };

  return {
    rows,
    groupBy: column,
    /** Missing while the rows are not grouped. */
    groups:
      column &&
      grouped(rows, column, { filters: seen.filters, levels }).map((one) => ({
        ...one,
        folded: folded.includes(one.value),
      })),
    group,
    foldAll: (values: string[]) => setFolded(values),
    fold: (value: string) =>
      setFolded(folded.includes(value) ? folded.filter((one) => one !== value) : [...folded, value]),
    levels,
    /** A value was changed since, so the rows no longer stand in this order. */
    stale,
    search,
    today,
    filters: seen.filters,
    offered: seen.offered,
    narrowed: seen.narrowed,
    /** Changes only when something else is searched or filtered. */
    question: JSON.stringify([asked.search, asked.filters]),
    /** Something is searched, filtered, grouped or ordered in another way than at the start. */
    changed: seen.narrowed || column !== undefined || JSON.stringify(levels) !== JSON.stringify(start),
    /** A picked value that no longer fits is dropped for good, and does not come back with the next search. */
    setSearch: (text: string) => {
      setAsked({ ...asked, search: text, filters: see(all, columns, { search: text, filters: seen.filters }, today).filters });
      // What is found is not hidden in a folded group.
      setFolded([]);
    },
    setFilter: (key: string, filter: Filter | undefined) => {
      setAsked({ ...asked, filters: { ...seen.filters, [key]: filter } });
      setFolded([]);
    },
    sortBy: (key: string, more: boolean) => setAsked({ ...asked, levels: clicked(levels, key, { more, stale }) }),
    reset: () => {
      setAsked({ search: '', filters: {}, levels: start });
      group(undefined);
    },
  };
}
