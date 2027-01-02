import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { usePhone, useTouch } from '../../lib/usePhone';
import { Icon } from '../Icon';
import css from './FilterWindow.module.css';
import { type Column, type DateRule, type Filter, counts, pick, ruleNames } from './look';

interface FilterWindowProps<Row> {
  column: Column<Row>;
  /** It stands under this one. Without it, it is a part of what it is in, such as the filters of a phone. */
  button?: HTMLElement;
  offered: string[];
  filter: Filter | undefined;
  onFilter: (filter: Filter | undefined) => void;
  /** Needed with a button. */
  onClose?: () => void;
}

const WIDTH = 280;
const HEIGHT = 330;
const GAP = 8;

/** Under its button, or above it where there is more room. */
function placeAt({ left, top, bottom }: DOMRect): CSSProperties {
  const below = window.innerHeight - bottom;
  const under = below > HEIGHT || below > top;
  return {
    left: Math.max(GAP, Math.min(left, window.innerWidth - WIDTH - GAP)),
    ...(under ? { top: bottom + 3 } : { bottom: window.innerHeight - top + 3 }),
    maxHeight: Math.min(HEIGHT, (under ? below : top) - GAP),
  };
}

const monthName = (month: string, length: 'long' | 'short') =>
  new Date(`${month}-01T12:00`).toLocaleDateString('en-GB', { month: length });

/** One line of the list: a value, or all days of a year or month. */
interface Line {
  id: string;
  name: string;
  values: string[];
  depth: number;
  folds?: boolean;
}

/** The days under their months and years, as far as those are unfolded. */
function linesOfDays(days: string[], unfolded: readonly string[]): Line[] {
  const starts = (length: number, among: string[]) => [...new Set(among.map((day) => day.slice(0, length)))];
  return starts(4, days).flatMap((year) => {
    const inYear = days.filter((day) => day.startsWith(year));
    const line: Line = { id: year, name: year, values: inYear, depth: 0, folds: true };
    if (!unfolded.includes(year)) return [line];
    const months = starts(7, inYear).flatMap((month) => {
      const inMonth = inYear.filter((day) => day.startsWith(month));
      const own: Line = { id: month, name: monthName(month, 'long'), values: inMonth, depth: 1, folds: true };
      const short = monthName(month, 'short');
      const each = inMonth.map((day) => ({ id: day, name: `${Number(day.slice(8))} ${short}`, values: [day], depth: 2 }));
      return unfolded.includes(month) ? [own, ...each] : [own];
    });
    return [line, ...months];
  });
}

/** The values of one column with tick boxes. */
export function FilterWindow<Row>({ column, button, offered, filter, onFilter, onClose }: FilterWindowProps<Row>) {
  const { name, dates = false, amount, label = (value: string) => value } = column;
  const box = useRef<HTMLDivElement>(null);
  const touch = useTouch();
  const phone = usePhone() || !button;
  const [search, setSearch] = useState('');
  const [several, setSeveral] = useState(false);
  /** What was clicked last, where a run with Shift begins. */
  const [since, setSince] = useState<string[]>();
  const [unfolded, setUnfolded] = useState(() => [...new Set(offered.map((day) => day.slice(0, 4)))].slice(-1));
  const [place] = useState(() => button && placeAt(button.getBoundingClientRect()));

  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!button) return;
    const press = ({ target }: Event) => {
      if (!(target instanceof Node) || box.current?.contains(target) || button.contains(target)) return;
      close.current?.();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Only this, and not the window around the list.
      event.preventDefault();
      event.stopPropagation();
      close.current?.();
      button.focus();
    };
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [button]);

  const rule = filter && !Array.isArray(filter) && filter.rule !== 'range' ? filter : undefined;
  const typed = filter && !Array.isArray(filter) && filter.rule === 'range' ? filter : undefined;
  const range = typed ?? { rule: 'range' as const, from: '', to: '' };
  const picked = Array.isArray(filter) ? filter : offered;
  const wanted = search.trim().toLowerCase();
  const shown = dates ? offered : offered.filter((value) => label(value).toLowerCase().includes(wanted));
  const lines = dates
    ? linesOfDays(offered, unfolded)
    : shown.map((value): Line => ({ id: value, name: label(value), values: [value], depth: 0 }));
  const ticked = (values: string[]) => {
    const count = values.filter((value) => picked.includes(value)).length;
    return count === 0 ? false : count === values.length ? true : ('mixed' as const);
  };
  const all: Line = { id: '', name: wanted ? 'All shown' : 'All', values: shown, depth: 0 };
  const withAll = (several || dates) && shown.length > 0;

  const click = (values: string[], ctrl: boolean, shift: boolean) => {
    onFilter(
      pick({ values, offered, shown, picked: filter, several: several || ctrl, since: shift ? since : undefined }),
    );
    if (!shift) setSince(values);
  };
  /** Everything at once, or nothing. */
  const clickAll = () => {
    const rest = picked.filter((value) => !shown.includes(value));
    const next = ticked(shown) === true ? rest : [...rest, ...shown];
    onFilter(offered.every((value) => next.includes(value)) ? undefined : next);
  };
  const fill = (change: Partial<DateRule>) => rule && onFilter({ ...rule, ...change });
  const needs = rule && ['on', 'before', 'after', 'between'].includes(rule.rule);

  return (
    <div
      ref={box}
      className={`${css.filter} ${button ? css.window : ''} ${phone ? css.phone : ''}`}
      role={button ? 'dialog' : 'group'}
      aria-label={`Filter ${name.toLowerCase()}`}
      style={place}
    >
      <div className={css.top}>
        {amount ? (
          <>
            <input
              type="text"
              inputMode="decimal"
              aria-label={`From, in ${amount.unit}`}
              placeholder="From"
              autoComplete="off"
              autoFocus={!touch}
              value={range.from}
              onChange={({ target }) => onFilter({ ...range, from: target.value })}
            />
            –
            <input
              type="text"
              inputMode="decimal"
              aria-label={`To, in ${amount.unit}`}
              placeholder="To"
              autoComplete="off"
              value={range.to}
              onChange={({ target }) => onFilter({ ...range, to: target.value })}
            />
            {amount.unit}
          </>
        ) : dates ? (
          <select
            aria-label="How to choose dates"
            autoFocus={!touch}
            value={rule?.rule ?? 'pick'}
            onChange={({ target }) => {
              const chosen = target.value as DateRule['rule'] | 'pick';
              setSince(undefined);
              onFilter(chosen === 'pick' ? undefined : { rule: chosen, from: '', to: '' });
            }}
          >
            <option value="pick">Pick dates</option>
            {Object.entries(ruleNames).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        ) : (
          <input
            type="text"
            aria-label="Search this list"
            placeholder="Search…"
            autoComplete="off"
            // On a phone the keyboard would cover the list.
            autoFocus={!touch}
            value={search}
            onChange={({ target }) => setSearch(target.value)}
          />
        )}
        {!rule && !amount && (
          <button
            type="button"
            className={css.several}
            aria-label="Pick several"
            aria-pressed={several}
            title="Pick several: a click ticks or unticks. Without it, hold Ctrl to add or remove, or Shift to pick a run."
            onClick={() => setSeveral(!several)}
          >
            <Icon name="several" />
          </button>
        )}
        <button
          type="button"
          className={css.clear}
          disabled={!counts(filter)}
          onClick={() => {
            setSince(undefined);
            onFilter(undefined);
          }}
        >
          Clear
        </button>
      </div>
      {rule && needs && (
        <div className={css.top}>
          <input type="date" aria-label="Date" value={rule.from} onChange={({ target }) => fill({ from: target.value })} />
          {rule.rule === 'between' && (
            <input type="date" aria-label="To date" value={rule.to} onChange={({ target }) => fill({ to: target.value })} />
          )}
        </div>
      )}
      {!rule && !amount && (
        <div className={css.values}>
          {[...(withAll ? [all] : []), ...lines].map((line) => {
            const { id, values, depth, folds } = line;
            const isOpen = unfolded.includes(id);
            return (
              <div key={id} className={css.line} style={{ paddingLeft: depth * 14 }}>
                {folds && (
                  <button
                    type="button"
                    className={css.fold}
                    aria-label={`${isOpen ? 'Fold' : 'Unfold'} ${line.name}`}
                    onClick={() => setUnfolded(isOpen ? unfolded.filter((one) => one !== id) : [...unfolded, id])}
                  >
                    <Icon name={isOpen ? 'more' : 'forward'} size={13} />
                  </button>
                )}
                <button
                  type="button"
                  className={css.value}
                  role="checkbox"
                  aria-checked={ticked(values)}
                  onClick={(event) =>
                    line === all ? clickAll() : click(values, event.ctrlKey || event.metaKey, event.shiftKey)
                  }
                >
                  <span className={css.tick}>
                    {ticked(values) && <Icon name={ticked(values) === true ? 'check' : 'minus'} size={10} />}
                  </span>
                  <span className={css.name}>{line.name}</span>
                </button>
              </div>
            );
          })}
          {lines.length === 0 && <p>No matches</p>}
        </div>
      )}
    </div>
  );
}
