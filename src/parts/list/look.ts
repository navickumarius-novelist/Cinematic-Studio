/** How every list searches, filters and sorts. The rules are told in the `lists` skill. */

export interface Column<Row> {
  key: string;
  name: string;
  /** What a row has here, as the filter offers it. In a column of dates these are days: "2027-01-31". */
  values: (row: Row) => string[];
  /** What is shown, which is what the search looks in. The values, if left out. */
  text?: (row: Row) => string;
  order: (row: Row) => string | number;
  /** How the filter names a value, where that is not the value itself. */
  label?: (value: string) => string;
  /** The value that stands for having none. The filter offers it last. */
  none?: string;
  dates?: boolean;
  /** Free text, such as a name or a prompt. Hardly two are the same, so there is no filter, only the search. */
  free?: boolean;
  /** An amount, such as a file size. Its filter is from one to another, counted in `unit`. */
  amount?: { unit: string; of: (row: Row) => number };
  /** Values that are offered, and stay picked, also while no row has them. */
  always?: string[];
}

export const rules = ['on', 'before', 'after', 'between', 'past', 'upcoming', 'thisMonth', 'nextMonth'] as const;
export interface DateRule {
  rule: (typeof rules)[number];
  from: string;
  to: string;
}

/** From one amount to another, as they were typed. Either can be left empty. */
export interface RangeRule {
  rule: 'range';
  from: string;
  to: string;
}
/** What was typed as a number, also with a comma. */
function amountOf(typed: string): number | undefined {
  const amount = Number(typed.trim().replace(',', '.'));
  return typed.trim() && Number.isFinite(amount) ? amount : undefined;
}

/** The picked values, or a rule for dates or amounts. */
export type Filter = string[] | DateRule | RangeRule;
export type Filters = Record<string, Filter | undefined>;

export interface Level {
  key: string;
  down: boolean;
}

export interface Asked {
  search: string;
  filters: Filters;
  /** What is ordered by first comes first. */
  levels: Level[];
}

const twoDigits = (value: number) => String(value).padStart(2, '0');

/** The day on the clock of this device, as dates are compared: "2027-01-31". */
export function dayOf(time: number): string {
  const date = new Date(time);
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

/** A rule counts once its dates are filled in. */
export function counts(filter: Filter | undefined): filter is Filter {
  if (!filter) return false;
  if (Array.isArray(filter)) return true;
  const { rule, from, to } = filter;
  if (rule === 'range') return amountOf(from) !== undefined || amountOf(to) !== undefined;
  if (rule === 'between') return Boolean(from && to);
  return ['on', 'before', 'after'].includes(rule) ? Boolean(from) : true;
}

function fitsRange({ from, to }: RangeRule, amount: number): boolean {
  const ends = [amountOf(from) ?? -Infinity, amountOf(to) ?? Infinity];
  return amount >= Math.min(...ends) && amount <= Math.max(...ends);
}

function monthAfter(day: string): string {
  const [year = 0, month = 0] = day.split('-').map(Number);
  return month === 12 ? `${year + 1}-01` : `${year}-${twoDigits(month + 1)}`;
}

function fitsRule({ rule, from, to }: DateRule, day: string, today: string): boolean {
  switch (rule) {
    case 'on':
      return day === from;
    case 'before':
      return day < from;
    case 'after':
      return day > from;
    case 'between':
      return from <= to ? day >= from && day <= to : day >= to && day <= from;
    case 'past':
      return day < today;
    case 'upcoming':
      return day >= today;
    case 'thisMonth':
      return day.startsWith(today.slice(0, 7));
    case 'nextMonth':
      return day.startsWith(monthAfter(today));
  }
}

export const ruleNames: Record<DateRule['rule'], string> = {
  on: 'On…',
  before: 'Before…',
  after: 'After…',
  between: 'Between…',
  past: 'Past (before today)',
  upcoming: 'Upcoming (today on)',
  thisMonth: 'This month',
  nextMonth: 'Next month',
};

const dayName = (day: string) =>
  new Date(`${day}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** What a filter leaves, in a few words. */
export function filterText<Row>({ label = (value) => value, dates, amount }: Column<Row>, filter: Filter | undefined) {
  if (!counts(filter)) return 'All';
  if (Array.isArray(filter)) {
    if (filter.length === 0) return 'None';
    if (!dates) return filter.map(label).join(', ');
    return filter.length === 1 ? dayName(filter[0]!) : `${filter.length} days`;
  }
  const { rule, from, to } = filter;
  if (rule === 'range') {
    const unit = amount?.unit ?? '';
    return from && to ? `${from}–${to} ${unit}` : from ? `From ${from} ${unit}` : `To ${to} ${unit}`;
  }
  if (rule === 'between') return `${dayName(from)} – ${dayName(to)}`;
  return ['on', 'before', 'after'].includes(rule) ? ruleNames[rule].replace('…', ` ${dayName(from)}`) : ruleNames[rule];
}

const fits = <Row>(row: Row, { key, values, amount }: Column<Row>, filters: Filters, today: string) => {
  const filter = filters[key];
  if (!counts(filter)) return true;
  if (!Array.isArray(filter) && filter.rule === 'range') return !amount || fitsRange(filter, amount.of(row));
  return values(row).some((value) =>
    Array.isArray(filter) ? filter.includes(value) : fitsRule(filter, value, today),
  );
};

export interface Seen<Row> {
  rows: Row[];
  /** The filters without the picked values that fit nothing any more. */
  filters: Filters;
  /** What the filter of each column can offer, by its key. */
  offered: Map<string, string[]>;
  /** Whether anything is searched or filtered. */
  narrowed: boolean;
}

const compare = (a: string | number, b: string | number) =>
  typeof a === 'number' && typeof b === 'number'
    ? a - b
    : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });

/** What is left of the rows. Values offered in a column fit the search and the other filters. */
export function see<Row>(
  all: readonly Row[],
  columns: readonly Column<Row>[],
  { search, filters }: Pick<Asked, 'search' | 'filters'>,
  today: string,
): Seen<Row> {
  const wanted = search.trim().toLowerCase();
  const textOf = (row: Row) =>
    columns.map(({ text, values }) => (text ? text(row) : values(row).join(' '))).join('\n');
  const found = wanted ? all.filter((row) => textOf(row).toLowerCase().includes(wanted)) : all;

  const offer = (column: Column<Row>, now: Filters): string[] => {
    const left = found.filter((row) => columns.every((one) => one === column || fits(row, one, now, today)));
    const label = column.label ?? ((value: string) => value);
    return [...new Set([...(column.always ?? []), ...left.flatMap(column.values)])].sort(
      (a, b) => Number(a === column.none) - Number(b === column.none) || compare(label(a), label(b)),
    );
  };

  let now = filters;
  // Dropping a value in one column can bring back what another offers, so it is looked at again.
  for (let round = 0; round < columns.length; round++) {
    const next = { ...now };
    for (const column of columns) {
      const picked = now[column.key];
      if (!Array.isArray(picked) || picked.length === 0) continue;
      const offered = offer(column, now);
      const left = picked.filter((value) => offered.includes(value));
      if (left.length < picked.length) next[column.key] = left.length > 0 ? left : undefined;
    }
    if (JSON.stringify(next) === JSON.stringify(now)) break;
    now = next;
  }
  return {
    rows: found.filter((row) => columns.every((column) => fits(row, column, now, today))),
    filters: now,
    offered: new Map(columns.map((column) => [column.key, offer(column, now)])),
    narrowed: wanted !== '' || columns.some(({ key }) => counts(now[key])),
  };
}

const comparing =
  <Row>(columns: readonly Column<Row>[], levels: readonly Level[]) =>
  (a: Row, b: Row) => {
    for (const { key, down } of levels) {
      const order = columns.find((column) => column.key === key)?.order;
      const difference = order ? compare(order(a), order(b)) : 0;
      if (difference !== 0) return down ? -difference : difference;
    }
    return 0;
  };

export const sorted = <Row>(rows: readonly Row[], columns: readonly Column<Row>[], levels: readonly Level[]) =>
  [...rows].sort(comparing(columns, levels));

export interface Group<Row> {
  /** The value they share. In a column of dates it is their month: "2027-01". */
  value: string;
  name: string;
  rows: Row[];
}

/** Whether rows can be put together by what they have here. Free text and amounts are hardly ever the same. */
export const canGroup = <Row>({ free, amount }: Column<Row>) => !free && !amount;

/**
 * The rows put together by one column, each in the order they came. A row with several values stands in
 * each of their groups, but in none that the filter of this column leaves out.
 */
export function grouped<Row>(
  rows: readonly Row[],
  { key, values, label = (value) => value, none, dates }: Column<Row>,
  { filters, levels }: Pick<Asked, 'filters' | 'levels'>,
): Group<Row>[] {
  const filter = filters[key];
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const own = values(row).filter((value) => !Array.isArray(filter) || filter.includes(value));
    for (const value of new Set(dates ? own.map((day) => day.slice(0, 7)) : own)) {
      const group = groups.get(value);
      if (group) group.push(row);
      else groups.set(value, [row]);
    }
  }
  const nameOf = (value: string) =>
    dates ? new Date(`${value}-01T12:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : label(value);
  const turned = levels.find((level) => level.key === key)?.down ? -1 : 1;
  return [...groups]
    .map(([value, own]) => ({ value, name: nameOf(value), rows: own }))
    .sort(
      (a, b) =>
        Number(a.value === none) - Number(b.value === none) ||
        turned * (dates ? compare(a.value, b.value) : compare(a.name, b.name)),
    );
}

/** Whether rows still stand in this order, or a value was changed since. */
export function inOrder<Row>(rows: readonly Row[], columns: readonly Column<Row>[], levels: readonly Level[]) {
  const compareRows = comparing(columns, levels);
  return rows.every((row, index) => index === 0 || compareRows(rows[index - 1]!, row) <= 0);
}

/** The levels after a heading was clicked. With `more`, Ctrl, it is added to the others. */
export function clicked(levels: Level[], key: string, { more = false, stale = false } = {}): Level[] {
  const at = levels.findIndex((level) => level.key === key);
  // A new list of the same levels puts the rows in that order again.
  if (stale && at >= 0) return [...levels];
  const flipped = (level: Level) => ({ key, down: !level.down });
  if (more) {
    return at < 0
      ? [...levels, { key, down: false }]
      : levels.map((level) => (level.key === key ? flipped(level) : level));
  }
  return [at === 0 && levels.length === 1 ? flipped(levels[0]!) : { key, down: false }];
}

interface Selecting {
  /** Everything that is shown, in order. */
  shown: string[];
  chosen: readonly string[];
  ctrl: boolean;
  /** Shift was held: everything from the one clicked before this. */
  since?: string;
}

/** What is chosen in the list after a row was clicked. */
export function select(id: string, { shown, chosen, ctrl, since }: Selecting): string[] {
  const from = since === undefined ? -1 : shown.indexOf(since);
  if (from >= 0) {
    const to = shown.indexOf(id);
    const run = shown.slice(Math.min(from, to), Math.max(from, to) + 1);
    return ctrl ? [...new Set([...chosen, ...run])] : run;
  }
  if (!ctrl) return [id];
  return chosen.includes(id) ? chosen.filter((one) => one !== id) : [...chosen, id];
}

interface Picking {
  /** What a click is on: one value, or all days of a month or year. */
  values: string[];
  /** Everything the filter offers, and the part that its own search leaves, in order. */
  offered: string[];
  shown: string[];
  picked: Filter | undefined;
  /** Ctrl, or "Pick several". */
  several: boolean;
  /** Shift was held: everything from the values clicked before this. */
  since?: string[];
}

/** The filter after a value was clicked. Undefined when everything is picked, which is no filter. */
export function pick({ values, offered, shown, picked, several, since }: Picking): string[] | undefined {
  const now = Array.isArray(picked) ? picked : offered;
  const settle = (next: string[]) => (offered.every((value) => next.includes(value)) ? undefined : next);
  if (since) {
    const places = [...since, ...values].map((value) => shown.indexOf(value)).filter((place) => place >= 0);
    const run = shown.slice(Math.min(...places), Math.max(...places) + 1);
    return settle(several ? [...new Set([...now, ...run])] : run);
  }
  if (!several) return settle(values);
  return settle(
    values.every((value) => now.includes(value))
      ? now.filter((value) => !values.includes(value))
      : [...new Set([...now, ...values])],
  );
}
