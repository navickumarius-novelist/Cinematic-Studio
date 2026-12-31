import { type MouseEvent, type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { isNotMade, type Span } from '../data/cinematic';
import { ConflictWindow } from '../library/ConflictWindow';
import { ALL_CINEMATICS } from '../lib/address';
import { formatClock } from '../lib/time';
import { useVisibleArea } from '../lib/visibleArea';
import { Button } from '../parts/Button';
import { Icon } from '../parts/Icon';
import { SaveStatus } from '../parts/SaveStatus';
import { ShotPicture } from '../parts/ShotPicture';
import type { Item } from '../saving/studio';
import { EditBar } from './EditBar';
import { type Cursor, SpeakerField, WordsField } from './OpenRow';
import {
  type Addable,
  type Edited,
  NARRATOR,
  add,
  move,
  remove,
  setSpeaker,
  setText,
  startScript,
} from './edit';
import css from './PhoneScript.module.css';
import { rowBeingRead, scrollToShow, sectionOnScreen } from './place';
import { type Entry, type Row, type Scene, listEntries, toScript } from './script';
import { useEditing } from './useEditing';

/** What stays on screen whether or not the cues are shown. */
const STAYS = 'data-stays';

/** Marks the row being edited. */
const OPEN = 'data-open';

/** The whole script on a phone: layout F in issue #1, written right in the text as agreed in #8. */
export function PhoneScript({ item, safe }: { item: Item; safe: boolean }) {
  const cinematic = item.data;
  const scenes = useMemo(() => toScript(cinematic), [cinematic]);
  const [cues, setCues] = useState(true);
  const [current, setCurrent] = useState(0);
  const view = useRef<HTMLElement>(null);
  const numbers = useRef<HTMLElement>(null);
  /** Where a tap on a number led. Near the end the chapter cannot reach the top, but it was chosen. */
  const jumpedTo = useRef<number>(undefined);
  /** The row being read and its place, kept while the cues around it come and go. */
  const reading = useRef<{ row: Element; top: number }>(undefined);

  const { open, setOpen, canUndo, undo, apply } = useEditing(item);
  const [cursor, setCursor] = useState<Cursor>({});
  const [settling, setSettling] = useState(false);
  const area = useVisibleArea();
  const editing = open !== undefined;
  const opened = editing ? listEntries(scenes)[open] : undefined;

  const openRow = (at: number, event: MouseEvent) => {
    setCursor({ at: tappedLetter(event) });
    setOpen(at);
  };
  /** Keeps the cursor among the words of a row that moves, and puts it into one that is new. */
  const change = (edited: Edited | undefined, moved = false) => {
    const field = document.activeElement;
    setCursor({ at: moved && field instanceof HTMLTextAreaElement ? field.selectionStart : undefined });
    apply(edited);
  };
  const addBelow = (kind: Addable) => {
    if (open === undefined) return;
    if (kind !== 'line' && kind !== 'chapter') setCues(true);
    change(add(cinematic, open, kind));
  };
  const moved = (by: -1 | 1) => (open === undefined ? undefined : move(cinematic, open, by, !cues));
  const [up, down] = [moved(-1), moved(1)];
  const without = editing ? remove(cinematic, open) : undefined;

  // The row being edited always stays above the bar and the keyboard.
  useLayoutEffect(() => {
    const element = view.current;
    const row = element?.querySelector(`[${OPEN}]`);
    if (!element || !row) return;
    const field = row.querySelector('textarea');
    const read = field ? field.selectionEnd / Math.max(1, field.value.length) : 0;
    element.scrollTop += scrollToShow(row.getBoundingClientRect(), element.getBoundingClientRect(), read);
  }, [open, cinematic, area?.height]);

  const findCurrent = () => {
    const element = view.current;
    if (!element || element.scrollTop === jumpedTo.current) return;
    jumpedTo.current = undefined;
    const sections = [...element.querySelectorAll<HTMLElement>(':scope > section')];
    setCurrent(sectionOnScreen(sections.map(({ offsetTop }) => offsetTop), element));
  };

  const jump = (index: number) => {
    const element = view.current;
    const section = element?.children[index] as HTMLElement | undefined;
    if (!element || !section) return;
    element.scrollTop = section.offsetTop;
    jumpedTo.current = element.scrollTop;
    setCurrent(index);
  };

  const toggleCues = () => {
    const element = view.current;
    if (!element) return;
    setOpen(undefined);
    const rows = [...element.querySelectorAll(`[${STAYS}]`)];
    const tops = rows.map((row) => row.getBoundingClientRect().top);
    const index = rowBeingRead(tops, element.getBoundingClientRect());
    const row = rows[index];
    reading.current = row && { row, top: tops[index] ?? 0 };
    setCues(!cues);
  };

  useLayoutEffect(() => {
    if (!view.current || !reading.current) return;
    const { row, top } = reading.current;
    reading.current = undefined;
    view.current.scrollTop += row.getBoundingClientRect().top - top;
  }, [cues]);

  // The chapters can also move without scrolling: by a change from another device, or with the cues.
  useLayoutEffect(() => {
    jumpedTo.current = undefined;
    findCurrent();
  }, [scenes, cues]);

  // Moves only the strip of numbers. `scrollIntoView` could move the page as well.
  useLayoutEffect(() => {
    const strip = numbers.current;
    const number = strip?.querySelector<HTMLElement>('[aria-current]');
    if (!strip || !number) return;
    strip.scrollLeft = number.offsetLeft - (strip.clientWidth - number.offsetWidth) / 2;
  }, [current, scenes]);

  const speakers = [...new Set([NARRATOR, ...cinematic.lines.map(({ speaker }) => speaker)])];
  const calm = safe && (item.state === 'saved' || item.state === 'saving');
  return (
    <div
      className={`${css.script} ${editing ? css.editing : ''}`}
      style={editing && area ? { top: area.top, height: area.height } : undefined}
    >
      <header className={css.top}>
        <a href={ALL_CINEMATICS} className={css.back} aria-label="All cinematics">
          <Icon name="back" size={16} />
        </a>
        <div className={css.title}>
          <h1>
            Script <span className={css.name}>{cinematic.name}</span>
          </h1>
          {item.sample ? (
            <span className={css.sample}>Sample</span>
          ) : (
            <div className={calm ? css.saved : css.trouble}>
              <SaveStatus state={item.state} safe={safe} onConflict={() => setSettling(true)} />
            </div>
          )}
        </div>
        {!item.sample && (
          <button type="button" className={css.undo} aria-label="Undo" disabled={!canUndo} onClick={undo}>
            <Icon name="undo" size={17} />
          </button>
        )}
        {scenes.length > 0 && (
          <button type="button" className={css.cues} aria-pressed={cues} onClick={toggleCues}>
            Cues
            <span className={css.box}>{cues && <Icon name="check" size={12} />}</span>
          </button>
        )}
        {cinematic.chapters.length > 0 && (
          <nav className={css.numbers} aria-label="Chapters" ref={numbers}>
            {scenes.map(({ chapter, number }, index) =>
              chapter ? (
                <button
                  key={number}
                  type="button"
                  aria-label={`${number} ${chapter.title}`}
                  aria-current={index === current ? 'location' : undefined}
                  onClick={() => jump(index)}
                >
                  <span>{number}</span>
                </button>
              ) : null,
            )}
          </nav>
        )}
      </header>
      {scenes.length > 0 ? (
        <main className={css.view} ref={view} onScroll={findCurrent}>
          {scenes.map((scene, index) => (
            <SceneRows
              key={scene.number ?? 'before'}
              scene={scene}
              cues={cues}
              first={listEntries(scenes.slice(0, index)).length}
              open={open}
              onOpen={item.sample ? undefined : openRow}
              field={(entry, at) => ({
                words: (
                  <WordsField
                    value={wordsOf(entry)}
                    hint={hints[entry.kind]}
                    cursor={cursor}
                    single={entry.kind === 'chapter'}
                    onChange={(text) => apply(setText(cinematic, at, text), 'words')}
                  />
                ),
                speaker: entry.kind === 'line' && (
                  <SpeakerField
                    speaker={entry.item.speaker}
                    speakers={speakers}
                    onChange={(speaker) => change(setSpeaker(cinematic, at, speaker), true)}
                    onName={(speaker) => apply(setSpeaker(cinematic, at, speaker), 'name')}
                    onNamed={() => setCursor({})}
                  />
                ),
              })}
            />
          ))}
          {!cues && cinematic.lines.length === 0 && (
            <p className={css.noLines}>No spoken lines yet. Turn on Cues to see the pictures and sounds.</p>
          )}
        </main>
      ) : (
        <main className={css.empty}>
          <h2>This script is empty</h2>
          <p>Write the first line here. Pictures, sounds and more chapters can be added as you go.</p>
          <Button main onClick={() => change(startScript(cinematic))}>
            Start writing
          </Button>
        </main>
      )}
      {opened && (
        <EditBar
          key={open}
          onAdd={addBelow}
          onUp={up && (() => change(up, true))}
          onDown={down && (() => change(down, true))}
          onRemove={without && (() => change(without))}
          onDone={() => setOpen(undefined)}
        />
      )}
      {settling && <ConflictWindow item={item} onClose={() => setSettling(false)} />}
    </div>
  );
}

/** The length is counted between the shown times, so the two always agree. */
function range({ start, duration }: Span) {
  const end = start + duration;
  const length = Math.floor(end) - Math.floor(start);
  return `${formatClock(start)}–${formatClock(end)} · ${length} s`;
}

/** The letter that was tapped, so a word can be corrected right away. */
function tappedLetter({ clientX, clientY, target }: MouseEvent): number | undefined {
  const words = (target as Element).closest(`.${css.words}`)?.querySelector(`.${css.text}`);
  const place = document.caretPositionFromPoint?.(clientX, clientY);
  return place && words?.contains(place.offsetNode) ? place.offset : undefined;
}

const names = { music: 'Music', ambience: 'Ambience', effect: 'Effect', pause: 'No speech' };

const hints: Record<Entry['kind'], string> = {
  chapter: 'Chapter title',
  picture: 'What the picture shows',
  line: 'Write the line',
  pause: 'What happens meanwhile',
  music: 'What music plays',
  ambience: 'What is heard around',
  effect: 'What sound happens',
};

function wordsOf({ kind, item }: Entry): string {
  if (kind === 'chapter') return item.title;
  if (kind === 'picture') return item.description ?? '';
  return kind === 'line' || kind === 'pause' ? item.text : item.name;
}

interface Field {
  words: ReactNode;
  speaker?: ReactNode;
}

interface SceneRowsProps {
  scene: Scene;
  cues: boolean;
  /** Where in the whole script this scene begins. */
  first: number;
  open: number | undefined;
  /** Missing when the script is only for reading. */
  onOpen?: (at: number, event: MouseEvent) => void;
  field: (entry: Entry, at: number) => Field;
}

function SceneRows({ scene, cues, first, open, onOpen, field }: SceneRowsProps) {
  const { chapter, number, rows } = scene;
  const firstRow = first + (chapter ? 1 : 0);
  const shown = rows
    .map((row, index) => ({ row, at: firstRow + index }))
    .filter(({ row }) => cues || row.kind === 'line');
  const how = (entry: Entry, at: number) => ({
    field: at === open ? field(entry, at) : undefined,
    onOpen: onOpen && at !== open ? (event: MouseEvent) => onOpen(at, event) : undefined,
  });
  const heading = chapter && how({ kind: 'chapter', item: chapter }, first);
  return (
    <section>
      {chapter && heading && (
        <div className={css.heading} {...{ [STAYS]: true }} {...openMark(heading.field)} onClick={heading.onOpen}>
          <span className={css.number}>{number}</span>
          <h2>
            {heading.field?.words ?? (
              <Tappable onOpen={heading.onOpen}>
                <span className={chapter.title ? css.text : css.hint}>{chapter.title || hints.chapter}</span>
              </Tappable>
            )}
          </h2>
          <span className={css.range}>{range(chapter)}</span>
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
}

const openMark = (field: Field | undefined) => (field ? { [OPEN]: true } : {});

interface ScriptRowProps {
  row: Row;
  field?: Field;
  onOpen?: (event: MouseEvent) => void;
}

function ScriptRow({ row, field, onOpen }: ScriptRowProps) {
  const common = { ...openMark(field), onClick: onOpen };
  const words = (label: ReactNode, empty = hints[row.kind]) => (
    <Words label={label} empty={empty} field={field?.words} onOpen={onOpen}>
      {wordsOf(row)}
    </Words>
  );
  if (row.kind === 'line') {
    const { speaker } = row.item;
    const narrator = speaker === NARRATOR ? css.narrator : '';
    return (
      <div className={css.line} {...{ [STAYS]: true }} {...common}>
        {words(field?.speaker ?? <span className={narrator}>{speaker}</span>)}
      </div>
    );
  }
  if (row.kind === 'picture') {
    const { id, palette } = row.item;
    return (
      <div className={`${css.cue} ${css.picture}`} {...common}>
        <ShotPicture palette={palette} className={css.thumbnail} />
        {words(
          <>
            {`Picture ${id}`}
            {isNotMade(palette) && <span className={css.notMade}>Not generated yet</span>}
          </>,
          range(row.item),
        )}
      </div>
    );
  }
  return (
    <div className={`${css.cue} ${css[row.kind]}`} {...common}>
      {words(names[row.kind])}
    </div>
  );
}

interface WordsProps {
  label: ReactNode;
  /** Shown while nothing is written. */
  empty: string;
  field?: ReactNode;
  onOpen?: (event: MouseEvent) => void;
  children: string;
}

function Words({ label, empty, field, onOpen, children }: WordsProps) {
  if (field) {
    return (
      <div className={css.words}>
        <div className={css.label}>{label}</div>
        {field}
      </div>
    );
  }
  return (
    <Tappable onOpen={onOpen}>
      <span className={css.label}>{label}</span>
      <span className={children ? css.text : `${css.text} ${css.hint}`}>{children || empty}</span>
    </Tappable>
  );
}

/** Words that open for editing. The tap itself is taken by the whole row around them. */
function Tappable({ onOpen, children }: { onOpen?: unknown; children: ReactNode }) {
  return onOpen ? (
    <button type="button" className={css.words}>
      {children}
    </button>
  ) : (
    <div className={css.words}>{children}</div>
  );
}
