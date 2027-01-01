import { type CSSProperties, type MouseEvent, type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { type Cinematic, isNotMade, type Span } from '../data/cinematic';
import { ConflictWindow } from '../library/ConflictWindow';
import { ALL_CINEMATICS } from '../lib/address';
import { formatClock } from '../lib/time';
import { useVisibleArea } from '../lib/visibleArea';
import { Button } from '../parts/Button';
import { Icon } from '../parts/Icon';
import { SaveStatus } from '../parts/SaveStatus';
import { ShotPicture } from '../parts/ShotPicture';
import { type Item, sameContent } from '../saving/studio';
import { AddMenu } from './AddMenu';
import { MusicWindow } from './MusicWindow';
import { type Cursor, RowTools, WordsField } from './OpenRow';
import { RemoveWindow } from './RemoveWindow';
import { SpeakerWindow } from './SpeakerWindow';
import {
  type Addable,
  type Edited,
  NARRATOR,
  add,
  moveTo,
  remove,
  setContinues,
  setSpeaker,
  setText,
  startScript,
} from './edit';
import css from './PhoneScript.module.css';
import { rowBeingRead, scrollToShow, sectionOnScreen } from './place';
import { type Entry, type Row, type Scene, listEntries, toScript } from './script';
import { KIND, PLACE, useCarry } from './useCarry';
import { useEditing } from './useEditing';

/** What stays on screen whether or not the cues are shown. */
const STAYS = 'data-stays';

/** Marks the chosen row. */
const OPEN = 'data-open';

/** What is being asked, and about which place in `listEntries`. */
type Question =
  | { about: 'kind'; below: number }
  | { about: 'speaker'; below: number }
  | { about: 'speaker'; at: number }
  | { about: 'music'; at: number }
  | { about: 'removing'; at: number };

/** The whole script on a phone: layout F in issue #1, changed in an edit mode as agreed in #8. */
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
  const [editing, setEditing] = useState(false);
  /** Whether the words of the chosen row are being written, or it is only chosen. */
  const [typing, setTyping] = useState(false);
  const [cursor, setCursor] = useState<Cursor>({});
  const [settling, setSettling] = useState(false);
  const [asked, setAsked] = useState<{ question: Question; seen: Cinematic }>();
  const ask = (question: Question) => setAsked({ question, seen: cinematic });
  // A question names a row by its place. After a change from another device that can be another row.
  const question = asked && sameContent(asked.seen, cinematic) ? asked.question : undefined;

  const entries = listEntries(scenes);
  const opened = open === undefined ? undefined : entries[open];
  const writing = typing && opened !== undefined && !goesOn(opened);
  const area = useVisibleArea();
  // Where the browser lays the keyboard over the page, instead of making room for it.
  const covered = writing && area ? Math.max(0, window.innerHeight - area.height) : 0;

  const choose = (at: number | undefined) => {
    setTyping(false);
    setOpen(at);
  };
  const write = (at: number, letter?: number) => {
    setCursor({ at: letter });
    setTyping(true);
    if (at !== open) setOpen(at);
  };
  const tapRow = (at: number, event: MouseEvent) => {
    if (at !== open) choose(at);
    else if (goesOn(entries[at])) ask({ about: 'music', at });
    // Among words being written a tap only moves the cursor, and the browser does that.
    else if (!writing) write(at, tappedLetter(event));
  };
  const toggleEditing = () => {
    choose(undefined);
    setEditing(!editing);
  };
  /** Goes on writing in a row that is new. */
  const start = (edited: Edited | undefined) => {
    if (!edited) return;
    apply(edited);
    setCursor({});
    setTyping(true);
  };

  const { carried, hand } = useCarry(view, editing, cinematic, (at, onto) => {
    setTyping(false);
    const moved = moveTo(cinematic, at, onto);
    if (moved) apply(moved);
    else setOpen(at);
  });

  /** Without a chosen row it goes below the last one on screen. */
  const addHere = () => {
    const screen = view.current?.getBoundingClientRect();
    const rows = [...(view.current?.querySelectorAll(`[${PLACE}]`) ?? [])];
    const seen = rows.findLast((row) => screen && row.getBoundingClientRect().bottom <= screen.bottom);
    const below = open ?? Number((seen ?? rows[0])?.getAttribute(PLACE) ?? entries.length - 1);
    ask({ about: 'kind', below });
  };
  const addBelow = (below: number, kind: Addable) => {
    setAsked(undefined);
    if (kind === 'line') return ask({ about: 'speaker', below });
    if (kind !== 'chapter') setCues(true);
    start(add(cinematic, below, kind));
  };
  const addLine = (below: number, speaker: string) => {
    setAsked(undefined);
    const line = add(cinematic, below, 'line');
    if (line?.at !== undefined) start(setSpeaker(line.cinematic, line.at, speaker));
  };
  const recast = (at: number, speaker: string) => {
    setAsked(undefined);
    apply(setSpeaker(cinematic, at, speaker));
    if (writing) setCursor({});
  };
  const changeMusic = (at: number, continues: boolean) => {
    setAsked(undefined);
    if (writing) setCursor({});
    if (continues === goesOn(entries[at])) return;
    const edited = setContinues(cinematic, at, continues);
    if (!continues) return start(edited);
    setTyping(false);
    apply(edited);
  };
  /** The music before a row. Without one there is nothing that could go on. */
  const musicBefore = (at: number) => entries.slice(0, at).findLast(({ kind }) => kind === 'music');
  const without = (at: number) => remove(cinematic, at);

  // The words being written always stay above the keyboard. Otherwise nothing scrolls by itself.
  useLayoutEffect(() => {
    const element = view.current;
    const row = element?.querySelector(`[${OPEN}]`);
    if (!writing || !element || !row) return;
    const field = row.querySelector('textarea');
    const read = field ? field.selectionEnd / Math.max(1, field.value.length) : 0;
    const { top, bottom } = element.getBoundingClientRect();
    element.scrollTop += scrollToShow(row.getBoundingClientRect(), { top, bottom: bottom - covered }, read);
  }, [writing, open, cinematic, area?.height, covered]);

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
    choose(undefined);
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

  // That all is well needs no words.
  const calm = item.sample || (safe && (item.state === 'saved' || item.state === 'saving'));
  return (
    <div
      className={`${css.script} ${writing ? css.writing : ''}`}
      style={writing ? { top: area?.top, '--covered': `${covered}px` } as CSSProperties : undefined}
    >
      <header className={css.top}>
        <a href={ALL_CINEMATICS} className={css.back} aria-label="All cinematics">
          <Icon name="back" size={16} />
        </a>
        <div className={css.title}>
          <h1>Script</h1>
          {item.sample && <span className={css.sample}>Sample</span>}
        </div>
        {!calm && (
          <div className={css.trouble}>
            <SaveStatus state={item.state} safe={safe} onConflict={() => setSettling(true)} />
          </div>
        )}
        {!item.sample && (
          <div className={css.actions}>
            <button type="button" aria-label="Undo" disabled={!canUndo} onClick={undo}>
              <Icon name="undo" size={17} />
            </button>
            {scenes.length > 0 && (
              <button type="button" aria-label="Edit" aria-pressed={editing} onClick={toggleEditing}>
                <span>
                  <Icon name={editing ? 'check' : 'edit'} size={17} />
                </span>
              </button>
            )}
          </div>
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
        <main
          className={`${css.view} ${editing ? css.editable : ''} ${carried === undefined ? '' : css.carrying}`}
          ref={view}
          onScroll={findCurrent}
          {...hand}
        >
          {scenes.map((scene, index) => (
            <SceneRows
              key={scene.number ?? 'before'}
              scene={scene}
              cues={cues}
              first={listEntries(scenes.slice(0, index)).length}
              open={editing ? open : undefined}
              carried={carried}
              onTap={editing ? tapRow : undefined}
              chosen={(entry, at) => ({
                words: writing && (
                  <WordsField
                    value={wordsOf(entry)}
                    hint={hints[entry.kind]}
                    cursor={cursor}
                    single={entry.kind === 'chapter'}
                    onChange={(text) => apply(setText(cinematic, at, text), true)}
                  />
                ),
                tools: (
                  <RowTools
                    writing={writing}
                    onWrite={goesOn(entry) ? undefined : () => (writing ? choose(at) : write(at))}
                    onAdd={() => ask({ about: 'kind', below: at })}
                    onRemove={without(at) && (() => ask({ about: 'removing', at }))}
                  />
                ),
                onLabel:
                  entry.kind === 'line'
                    ? () => ask({ about: 'speaker', at })
                    : entry.kind === 'music'
                      ? () => ask({ about: 'music', at })
                      : undefined,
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
          <Button main onClick={() => {
              setEditing(true);
              start(startScript(cinematic));
            }}>
            Start writing
          </Button>
        </main>
      )}
      {editing && scenes.length > 0 && !writing && !question && carried === undefined && (
        <button type="button" className={css.add} aria-label="Add" onClick={addHere}>
          <Icon name="plus" size={22} />
        </button>
      )}
      {question?.about === 'kind' && (
        <AddMenu onAdd={(kind) => addBelow(question.below, kind)} onClose={() => setAsked(undefined)} />
      )}
      {question?.about === 'speaker' && (
        <SpeakerWindow
          lines={cinematic.lines}
          speaker={'at' in question ? speakerOf(entries[question.at]) : undefined}
          onPick={(speaker) =>
            'at' in question ? recast(question.at, speaker) : addLine(question.below, speaker)
          }
          onClose={() => setAsked(undefined)}
        />
      )}
      {question?.about === 'music' && (
        <MusicWindow
          continues={goesOn(entries[question.at])}
          earlier={musicBefore(question.at) && wordsOf(musicBefore(question.at))}
          onPick={(continues) => changeMusic(question.at, continues)}
          onClose={() => setAsked(undefined)}
        />
      )}
      {question?.about === 'removing' && entries[question.at] && (
        <RemoveWindow
          kind={entries[question.at]!.kind}
          words={wordsOf(entries[question.at]!)}
          onRemove={() => {
            setAsked(undefined);
            setTyping(false);
            apply(without(question.at));
          }}
          onClose={() => setAsked(undefined)}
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

const names = { music: 'Music, new', ambience: 'Ambience', effect: 'Effect', pause: 'No speech' };

const hints: Record<Entry['kind'], string> = {
  chapter: 'Chapter title',
  picture: 'What the picture shows',
  line: 'Write the line',
  pause: 'What happens meanwhile',
  music: 'What music plays',
  ambience: 'What is heard around',
  effect: 'What sound happens',
};

function wordsOf(entry: Entry | undefined): string {
  if (!entry) return '';
  const { kind, item } = entry;
  if (kind === 'chapter') return item.title;
  if (kind === 'picture') return item.description ?? '';
  return kind === 'line' || kind === 'pause' ? item.text : item.name;
}

/** Whether a row lets the music before it go on. */
const goesOn = (entry: Entry | undefined) => entry?.kind === 'music' && entry.item.continues === true;

const speakerOf = (entry: Entry | undefined) => (entry?.kind === 'line' ? entry.item.speaker : undefined);

/** What the chosen row shows besides itself. */
interface Chosen {
  /** Missing while the words are only read. */
  words: ReactNode;
  tools: ReactNode;
  /** Missing where the label has nothing to choose. */
  onLabel?: () => void;
}

interface SceneRowsProps {
  scene: Scene;
  cues: boolean;
  /** Where in the whole script this scene begins. */
  first: number;
  open: number | undefined;
  carried: number | undefined;
  /** Missing while the script is only read. */
  onTap?: (at: number, event: MouseEvent) => void;
  chosen: (entry: Entry, at: number) => Chosen;
}

function SceneRows({ scene, cues, first, open, carried, onTap, chosen }: SceneRowsProps) {
  const { chapter, number, rows } = scene;
  const firstRow = first + (chapter ? 1 : 0);
  const shown = rows
    .map((row, index) => ({ row, at: firstRow + index }))
    .filter(({ row }) => cues || row.kind === 'line');
  const how = (entry: Entry, at: number): RowProps => ({
    chosen: at === open ? chosen(entry, at) : undefined,
    onTap: onTap && ((event) => onTap(at, event)),
    marks: {
      [PLACE]: at,
      [KIND]: entry.kind,
      [OPEN]: at === open || undefined,
      [STAYS]: entry.kind === 'line' || entry.kind === 'chapter' || undefined,
      'data-carried': at === carried || undefined,
    },
  });
  const heading = chapter && how({ kind: 'chapter', item: chapter }, first);
  return (
    <section>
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
}

interface RowProps {
  /** Set on the chosen row. */
  chosen?: Chosen;
  onTap?: (event: MouseEvent) => void;
  marks: Record<string, unknown>;
}

function ScriptRow({ row, chosen, onTap, marks }: RowProps & { row: Row }) {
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
          <Label name={`Character: ${speaker}`} onPick={chosen?.onLabel}>
            {name}
          </Label>,
        )}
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
            {isNotMade(palette) && !chosen && <span className={css.notMade}>Not generated yet</span>}
          </>,
          range(row.item),
        )}
      </div>
    );
  }
  const same = goesOn(row);
  const name = same ? 'Music, continues' : names[row.kind];
  return (
    <div className={`${css.cue} ${css[row.kind]} ${same ? css.same : ''}`} {...common}>
      {words(
        <Label name={`What the music does: ${same ? 'continues' : 'new'}`} onPick={chosen?.onLabel}>
          {name}
        </Label>,
        same ? 'The same music goes on' : undefined,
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
