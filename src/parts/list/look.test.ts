import { describe, expect, it } from 'vitest';

import { type Asked, type Column, type DateRule, canGroup, clicked, counts, dayOf, filterText, grouped, inOrder, pick, see, select, sorted } from './look';

interface Boat {
  name: string;
  ports: string[];
  day: string;
  crew: number;
}
const boats: Boat[] = [
  { name: 'Ana 10', ports: ['01', '02'], day: '2026-12-30', crew: 4 },
  { name: 'ana 9', ports: [], day: '2027-01-01', crew: 12 },
  { name: 'Brig', ports: ['02'], day: '2027-01-31', crew: 4 },
  { name: 'Cutter', ports: ['03'], day: '2027-02-01', crew: 7 },
];
const columns: Column<Boat>[] = [
  { key: 'name', name: 'Name', values: ({ name }) => [name], order: ({ name }) => name },
  {
    key: 'port',
    name: 'Port',
    values: ({ ports }) => (ports.length > 0 ? ports : ['None']),
    label: (value) => (value === '02' ? '02 Harbour' : value),
    order: ({ ports }) => ports.join(),
    none: 'None',
  },
  { key: 'day', name: 'Day', values: ({ day }) => [day], order: ({ day }) => day, dates: true },
  { key: 'crew', name: 'Crew', values: ({ crew }) => [`${crew} people`], order: ({ crew }) => crew },
];
const look = (asked: Partial<Asked>) => see(boats, columns, { search: '', filters: {}, ...asked }, '2027-01-01');
const names = (asked: Partial<Asked>) => look(asked).rows.map(({ name }) => name);

describe('search and filters', () => {
  it('looks in every column', () => {
    expect(names({ search: ' ANA ' })).toEqual(['Ana 10', 'ana 9']);
    expect(names({ search: '4 people' })).toEqual(['Ana 10', 'Brig']);
    expect(look({ search: '  ' }).narrowed).toBe(false);
    expect(look({ search: 'x' })).toMatchObject({ rows: [], narrowed: true });
  });

  it('shows what has any of the picked values, and fits every column', () => {
    expect(names({ filters: { port: ['02'] } })).toEqual(['Ana 10', 'Brig']);
    expect(names({ filters: { port: ['02', 'None'], crew: ['12 people'] } })).toEqual(['ana 9']);
    expect(names({ filters: { port: [] } })).toEqual([]);
  });

  it('offers what fits the search and the other filters, and having none last', () => {
    expect(look({}).offered.get('port')).toEqual(['01', '02', '03', 'None']);
    expect(look({ filters: { crew: ['4 people'] } }).offered.get('port')).toEqual(['01', '02']);
    // Its own filter does not narrow what it offers.
    expect(look({ filters: { port: ['01'] } }).offered.get('port')).toHaveLength(4);
  });

  it('drops a picked value that no longer fits', () => {
    const seen = look({ search: 'brig', filters: { port: ['02', '03'] } });
    expect(seen.filters.port).toEqual(['02']);
    expect(look({ search: 'brig', filters: { port: ['03'] } })).toMatchObject({
      filters: { port: undefined },
      rows: [{ name: 'Brig' }],
    });
  });

  it('knows the rules for dates', () => {
    const by = (rule: DateRule['rule'], from = '', to = '') => names({ filters: { day: { rule, from, to } } });
    expect(by('on', '2027-01-31')).toEqual(['Brig']);
    expect(by('before', '2027-01-01')).toEqual(['Ana 10']);
    expect(by('after', '2027-01-01')).toEqual(['Brig', 'Cutter']);
    expect(by('between', '2027-01-31', '2027-01-01')).toEqual(['ana 9', 'Brig']);
    expect(by('past')).toEqual(['Ana 10']);
    expect(by('upcoming')).toEqual(['ana 9', 'Brig', 'Cutter']);
    expect(by('thisMonth')).toEqual(['ana 9', 'Brig']);
    expect(by('nextMonth')).toEqual(['Cutter']);
    // December is followed by the next year.
    const december = see(boats, columns, { search: '', filters: { day: { rule: 'nextMonth', from: '', to: '' } } }, '2026-12-31');
    expect(december.rows.map(({ name }) => name)).toEqual(['ana 9', 'Brig']);
  });

  it('does not count a rule before its dates are filled in', () => {
    expect(names({ filters: { day: { rule: 'on', from: '', to: '' } } })).toHaveLength(4);
    expect(counts({ rule: 'between', from: '2027-01-01', to: '' })).toBe(false);
    expect(look({ filters: { day: { rule: 'after', from: '', to: '' } } }).narrowed).toBe(false);
  });

  it('counts days on the clock of this device', () => {
    expect(dayOf(new Date(2027, 0, 5, 23, 59).getTime())).toBe('2027-01-05');
  });
});

describe('amounts', () => {
  const amounts = columns.map((one) =>
    one.key === 'crew' ? { ...one, amount: { unit: 'people', of: ({ crew }: Boat) => crew } } : one,
  );
  const by = (from: string, to: string) =>
    see(boats, amounts, { search: '', filters: { crew: { rule: 'range', from, to } } }, '').rows.map(({ crew }) => crew);

  it('are filtered from one to another, and either can be left out', () => {
    expect(by('5', '8')).toEqual([7]);
    expect(by('7', '')).toEqual([12, 7]);
    expect(by('', '6,5')).toEqual([4, 4]);
    expect(by('8', '5')).toEqual([7]);
  });

  it('are not filtered by what is no number', () => {
    expect(by('', ' ')).toHaveLength(4);
    expect(by('many', '')).toHaveLength(4);
    expect(counts({ rule: 'range', from: '-', to: '' })).toBe(false);
  });
});

it('keeps a picked value that is always offered, also with no row that has it', () => {
  const always = columns.map((one) => (one.key === 'port' ? { ...one, always: ['09'] } : one));
  const seen = see(boats, always, { search: '', filters: { port: ['09'] } }, '');
  expect(seen).toMatchObject({ rows: [], filters: { port: ['09'] }, narrowed: true });
});

describe('choosing rows', () => {
  const shown = ['a', 'b', 'c', 'd'];
  const on = (id: string, more = {}) => select(id, { shown, chosen: ['b'], ctrl: false, ...more });

  it('takes one, adds or removes with Ctrl, and takes a run with Shift', () => {
    expect(on('c')).toEqual(['c']);
    expect(on('c', { ctrl: true })).toEqual(['b', 'c']);
    expect(on('b', { ctrl: true })).toEqual([]);
    expect(on('d', { since: 'b' })).toEqual(['b', 'c', 'd']);
    expect(on('a', { since: 'b' })).toEqual(['a', 'b']);
    expect(on('d', { since: 'c', ctrl: true })).toEqual(['b', 'c', 'd']);
  });

  it('takes only the clicked one when the one before it is hidden by now', () => {
    expect(on('c', { since: 'x' })).toEqual(['c']);
  });
});

describe('order', () => {
  const by = (...levels: { key: string; down: boolean }[]) =>
    sorted(boats, columns, levels).map(({ name }) => name);

  it('counts numbers in names, and takes a second level', () => {
    expect(by({ key: 'name', down: false })).toEqual(['ana 9', 'Ana 10', 'Brig', 'Cutter']);
    expect(by({ key: 'crew', down: false }, { key: 'name', down: true })).toEqual(['Brig', 'Ana 10', 'Cutter', 'ana 9']);
  });

  it('goes up, then down, and adds levels with Ctrl', () => {
    const up = clicked([], 'name');
    expect(up).toEqual([{ key: 'name', down: false }]);
    expect(clicked(up, 'name')).toEqual([{ key: 'name', down: true }]);
    const two = clicked(up, 'day', { more: true });
    expect(two).toEqual([...up, { key: 'day', down: false }]);
    expect(clicked(two, 'day', { more: true })[1]).toEqual({ key: 'day', down: true });
    expect(clicked(two, 'name')).toEqual(up);
  });

  it('notices a changed value, and the next click orders by it again', () => {
    const levels = [{ key: 'crew', down: false }];
    const rows = sorted(boats, columns, levels);
    expect(inOrder(rows, columns, levels)).toBe(true);
    const edited = rows.map((row, index) => (index === 0 ? { ...row, crew: 99 } : row));
    expect(inOrder(edited, columns, levels)).toBe(false);
    expect(clicked(levels, 'crew', { stale: true })).toEqual(levels);
  });
});

describe('picking values', () => {
  const offered = ['a', 'b', 'c', 'd'];
  const on = (values: string[], more = {}) =>
    pick({ values, offered, shown: offered, picked: undefined, several: false, ...more });

  it('picks only the clicked one, or adds and removes', () => {
    expect(on(['b'])).toEqual(['b']);
    expect(on(['b'], { picked: ['a'] })).toEqual(['b']);
    expect(on(['b'], { picked: ['a'], several: true })).toEqual(['a', 'b']);
    expect(on(['b'], { several: true })).toEqual(['a', 'c', 'd']);
  });

  it('is no filter once everything is picked', () => {
    expect(on(['d'], { picked: ['a', 'b', 'c'], several: true })).toBeUndefined();
  });

  it('takes the run between two, among those shown', () => {
    expect(on(['d'], { since: ['b'] })).toEqual(['b', 'c', 'd']);
    expect(on(['a'], { since: ['c'], shown: ['a', 'c', 'd'] })).toEqual(['a', 'c']);
    expect(on(['b'], { since: ['a'], picked: ['d'], several: true })).toEqual(['d', 'a', 'b']);
  });
});

describe('groups', () => {
  const by = (key: string, asked: Partial<Asked> = {}) =>
    grouped(boats, columns.find((column) => column.key === key)!, { filters: {}, levels: [], ...asked }).map(
      ({ name, rows }) => [name, ...rows.map((row) => row.name)],
    );

  it('puts a row in the group of each of its values, and those without one last', () => {
    expect(by('port')).toEqual([
      ['01', 'Ana 10'],
      ['02 Harbour', 'Ana 10', 'Brig'],
      ['03', 'Cutter'],
      ['None', 'ana 9'],
    ]);
  });

  it('shows no group that the filter of the same column leaves out', () => {
    expect(by('port', { filters: { port: ['01'] } })).toEqual([['01', 'Ana 10']]);
  });

  it('puts days together by month, and turns with the sorting', () => {
    const months = ['December 2026', 'January 2027', 'February 2027'];
    expect(by('day').map(([name]) => name)).toEqual(months);
    expect(by('day', { levels: [{ key: 'day', down: true }] }).map(([name]) => name)).toEqual(months.reverse());
    // Also as the second level.
    const levels = [
      { key: 'crew', down: false },
      { key: 'port', down: true },
    ];
    expect(by('port', { levels }).map(([name]) => name)).toEqual([
      '03',
      '02 Harbour',
      '01',
      'None',
    ]);
  });

  it('is not offered for free text and amounts', () => {
    const [name] = columns;
    expect(canGroup(name!)).toBe(true);
    expect(canGroup({ ...name!, free: true })).toBe(false);
    expect(canGroup({ ...name!, amount: { unit: 'MB', of: () => 1 } })).toBe(false);
  });
});

describe('a filter in words', () => {
  const port = columns.find(({ key }) => key === 'port')!;
  const days: Column<Boat> = { key: 'day', name: 'Day', values: ({ day }) => [day], order: ({ day }) => day, dates: true };
  const size: Column<Boat> = {
    ...{ key: 'size', name: 'Size', values: () => [], order: ({ crew }) => crew },
    amount: { unit: 'MB', of: ({ crew }) => crew },
  };

  it('tells the values by their names, and days by how many', () => {
    expect(filterText(port, undefined)).toBe('All');
    expect(filterText(port, [])).toBe('None');
    expect(filterText(port, ['01', '02'])).toBe('01, 02 Harbour');
    expect(filterText(days, ['2027-01-31'])).toBe('31 Jan 2027');
    expect(filterText(days, ['2027-01-31', '2027-02-01'])).toBe('2 days');
  });

  it('tells rules, once they are filled in', () => {
    expect(filterText(days, { rule: 'on', from: '', to: '' })).toBe('All');
    expect(filterText(days, { rule: 'before', from: '2027-02-01', to: '' })).toBe('Before 1 Feb 2027');
    expect(filterText(days, { rule: 'between', from: '2027-01-01', to: '2027-02-01' })).toBe('1 Jan 2027 – 1 Feb 2027');
    expect(filterText(days, { rule: 'thisMonth', from: '', to: '' })).toBe('This month');
    expect(filterText(size, { rule: 'range', from: '1', to: '5' })).toBe('1–5 MB');
    expect(filterText(size, { rule: 'range', from: '', to: '5' })).toBe('To 5 MB');
  });
});
