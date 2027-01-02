import { type MouseEvent, type ReactNode, memo } from 'react';

import { type Picture, type Shot, type Span, isOutdated } from '../data/cinematic';
import { formatClock, secondsOf } from '../lib/time';
import { Icon } from '../parts/Icon';
import { ShotPicture } from '../parts/ShotPicture';
import { isEmpty, pictureOf } from '../pictures/pictures';
import { NARRATOR } from './edit';
import css from './Rows.module.css';
import { type Entry, type Row, type Scene, goesOn, isLong, wordsOf } from './script';
import { STAYS } from './useCues';
import { KIND, PLACE } from './useCarry';

/** Marks the chosen row. */
export const OPEN = 'data-open';
/** Marks the row that is "here": the chosen one, or the one being played. */
const HERE = 'data-here';

/** What the list of rows needs while one of them is carried, and while they can be changed. */
export const listLook = (editable: boolean, carrying: boolean) =>
  `${editable ? css.editable : ''} ${carrying ? css.carrying : ''}`;

/** The length is counted between the shown times, so the two always agree. */
export function range({ start, duration }: Span) {
  const end = start + duration;
  const length = Math.floor(end) - Math.floor(start);
  return `${formatClock(start)}–${formatClock(end)} · ${length} s`;
}

const timeOfPicture = ({ start, duration }: Shot) => `${formatClock(start)} · ${secondsOf(duration)} s`;

/** The letter that was tapped, so a word can be corrected right away. */
export function tappedLetter({ clientX, clientY, target }: MouseEvent): number | undefined {
  const words = (target as Element).closest(`.${css.words}`)?.querySelector(`.${css.text}`);
  const place = document.caretPositionFromPoint?.(clientX, clientY);
  return place && words?.contains(place.offsetNode) ? place.offset : undefined;
}

const names = { music: 'Music', ambience: 'Ambience', effect: 'Effect', pause: 'No speech' };

export const hints: Record<Entry['kind'], string> = {
  chapter: 'Chapter title',
  picture: 'What the picture shows',
  line: 'Write the line',
  pause: 'What happens meanwhile',
  music: 'What music plays',
  ambience: 'What is heard around',
  effect: 'What sound happens',
};

/** What the chosen row shows besides itself. */
export interface Chosen {
  /** Missing while the words are only read. */
  words: ReactNode;
  tools: ReactNode;
}

interface SceneRowsProps {
  scene: Scene;
  /** All pictures of the cinematic. */
  pictures: readonly Picture[] | undefined;
  cues: boolean;
  /** Where in the whole script this scene begins. */
  first: number;
  /** The chosen row, and what it shows. Left out where it stands in another scene. */
  open: number | undefined;
  chosen: Chosen | undefined;
  /** The row with the mark "you are here". */
  here: number | undefined;
  carried: number | undefined;
  /** On the computer: the whole picture with its time, and every label can be picked. */
  wide?: boolean;
  /** Missing while the script is only read. */
  onTap?: (at: number, event: MouseEvent) => void;
  /** The label of a line, or of music or ambience, was picked. */
  onLabel?: (at: number) => void;
  /** The picture of a shot was tapped. Missing where it is only looked at. */
  onPicture?: (shot: Shot) => void;
}

/** Drawn again only when something in it changes, so that playing does not redraw a long script. */
export const SceneRows = memo(function SceneRows(props: SceneRowsProps) {
  const { scene, cues, first, open, here, carried, wide = false, onTap, onLabel } = props;
  const { chapter, number, rows } = scene;
  const firstRow = first + (chapter ? 1 : 0);
  const shown = rows
    .map((row, index) => ({ row, at: firstRow + index }))
    .filter(({ row }) => cues || row.kind === 'line');
  const how = (entry: Entry, at: number): RowProps => ({
    pictures: props.pictures,
    onPicture: props.onPicture,
    chosen: at === open ? props.chosen : undefined,
    wide,
    onTap: onTap && ((event) => onTap(at, event)),
    onLabel:
      onLabel && (wide || at === open) && (entry.kind === 'line' || isLong(entry))
        ? () => onLabel(at)
        : undefined,
    marks: {
      [PLACE]: at,
      [KIND]: entry.kind,
      [OPEN]: at === open || undefined,
      [HERE]: at === here || undefined,
      [STAYS]: entry.kind === 'line' || entry.kind === 'chapter' || undefined,
      'data-carried': at === carried || undefined,
    },
  });
  const heading = chapter && how({ kind: 'chapter', item: chapter }, first);
  return (
    <section className={wide ? css.wide : undefined}>
      {chapter && heading && (
        <div className={css.heading} {...heading.marks} onClick={heading.onTap}>
          <span className={css.number}>{number}</span>
          <h2>
            {heading.chosen?.words || (
              <Tappable onTap={heading.onTap}>
                <span className={chapter.title ? css.text : css.hint}>{chapter.title || hints.chapter}</span>
              </Tappable>
            )}
          </h2>
          <span className={css.range}>{range(chapter)}</span>
          {heading.chosen?.tools}
        </div>
      )}
      {shown.length > 0 && (
        <div className={css.rows}>
          {shown.map(({ row, at }) => (
            <ScriptRow key={`${row.kind} ${at - firstRow}`} row={row} {...how(row, at)} />
          ))}
        </div>
      )}
    </section>
  );
});

interface RowProps extends Pick<SceneRowsProps, 'pictures' | 'onPicture'> {
  /** Set on the chosen row. */
  chosen?: Chosen;
  wide: boolean;
  onTap?: (event: MouseEvent) => void;
  /** Missing where the label has nothing to choose. */
  onLabel?: () => void;
  marks: Record<string, unknown>;
}

function ScriptRow({ row, pictures, chosen, wide, onTap, onLabel, onPicture, marks }: RowProps & { row: Row }) {
  const common = { ...marks, onClick: onTap };
  const words = (label: ReactNode, empty = hints[row.kind]) => (
    <>
      <Words label={label} empty={empty} field={chosen?.words} onTap={onTap}>
        {wordsOf(row)}
      </Words>
      {chosen?.tools}
    </>
  );
  if (row.kind === 'line') {
    const { speaker } = row.item;
    const name = <span className={speaker === NARRATOR ? css.narrator : ''}>{speaker}</span>;
    return (
      <div className={css.line} {...common}>
        {words(
          <>
            <Label name={`Character: ${speaker}`} onPick={onLabel}>
              {name}
            </Label>
            {isOutdated(row.item) && <span className={css.outdated}>Voice out of date</span>}
          </>,
        )}
      </div>
    );
  }
  if (row.kind === 'picture') {
    const { id, palette } = row.item;
    const empty = isEmpty(pictures, row.item);
    const picture = (
      <ShotPicture palette={palette} picture={pictureOf(pictures, row.item)} className={css.thumbnail} />
    );
    return (
      <div className={`${css.cue} ${css.picture}`} {...common}>
        {onPicture && !(wide && empty) ? (
          <button
            type="button"
            className={`${css.thumbnail} ${empty ? css.noPicture : ''} ${wide ? css.enlarges : ''}`}
            title={wide ? 'Enlarge' : undefined}
            aria-label={empty ? `Add picture ${id}` : `Picture ${id}`}
            onClick={(event) => {
              event.stopPropagation();
              onPicture(row.item);
            }}
          >
            {empty ? <Icon name="upload" size={18} /> : picture}
          </button>
        ) : (
          picture
        )}
        {words(
          <>
            {`Picture ${id}`}
            {empty && wide && !chosen && <span className={css.notMade}>No picture yet</span>}
            {wide && <span className={css.times}>{timeOfPicture(row.item)}</span>}
          </>,
          wide ? undefined : range(row.item),
        )}
      </div>
    );
  }
  const same = goesOn(row);
  const does = same ? 'continues' : 'new';
  return (
    <div className={`${css.cue} ${css[row.kind]} ${same ? css.same : ''}`} {...common}>
      {words(
        <Label name={`What the ${row.kind} does: ${does}`} onPick={onLabel}>
          {isLong(row) ? `${names[row.kind]}, ${does}` : names[row.kind]}
        </Label>,
        same ? `The same ${row.kind} goes on` : undefined,
      )}
    </div>
  );
}

/** What a row is, or a button where that can be chosen. */
function Label({ name, onPick, children }: { name: string; onPick?: () => void; children: ReactNode }) {
  if (!onPick) return children;
  return (
    <button
      type="button"
      className={css.pick}
      aria-label={name}
      onClick={(event) => {
        event.stopPropagation();
        onPick();
      }}
    >
      {children}
      <Icon name="more" size={12} />
    </button>
  );
}

interface WordsProps {
  label: ReactNode;
  /** Shown while nothing is written. */
  empty: string;
  field?: ReactNode;
  onTap?: (event: MouseEvent) => void;
  children: string;
}

/** The label stands beside the words and not among them, because it can be a button itself. */
function Words({ label, empty, field, onTap, children }: WordsProps) {
  return (
    <div className={css.words}>
      <div className={css.label}>{label}</div>
      {field || (
        <Tappable onTap={onTap}>
          <span className={children ? css.text : `${css.text} ${css.hint}`}>{children || empty}</span>
        </Tappable>
      )}
    </div>
  );
}

/** Words that can be chosen. The tap itself is taken by the whole row around them. */
function Tappable({ onTap, children }: { onTap?: unknown; children: ReactNode }) {
  return onTap ? (
    <button type="button" className={css.words}>
      {children}
    </button>
  ) : (
    <div className={css.words}>{children}</div>
  );
}
