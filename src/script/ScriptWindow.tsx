import { type MouseEvent, type ReactNode, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { Cinematic, Shot } from '../data/cinematic';
import { Button } from '../parts/Button';
import { CloseButton } from '../parts/CloseButton';
import { Enlarged } from '../parts/Enlarged';
import { Icon } from '../parts/Icon';
import { LargeWindow } from '../parts/LargeWindow';
import { ShotPicture } from '../parts/ShotPicture';
import { ViewSwitch } from '../parts/ViewSwitch';
import { pictureOf } from '../pictures/pictures';
import { RowTools, WordsField, keepsCursor } from './OpenRow';
import { Questions } from './Questions';
import { type Chosen, SceneRows, hints, listLook, range, tappedLetter } from './Rows';
import css from './ScriptWindow.module.css';
import { startScript } from './edit';
import { hasJumped, rowAtTime, scrollToShow } from './place';
import { type Scene, listEntries, toScript, wordsOf } from './script';
import { PLACE, useCarry } from './useCarry';
import { useCues } from './useCues';
import type { Editing } from './useEditing';
import { type Rows, useRows } from './useRows';

/** Beside the picture, or in the middle over the dimmed editor. */
export type ScriptView = 'beside' | 'middle';

interface ScriptWindowProps {
  cinematic: Cinematic;
  /** The sample is only read. */
  editable: boolean;
  editing: Editing;
  view: ScriptView;
  onView: (view: ScriptView) => void;
  time: number;
  playing: boolean;
  /** Somebody chose a row: the player goes to it. */
  onGo: (cinematic: Cinematic, at: number) => void;
  /** Somebody went to another moment without choosing a row. */
  onSeek: (time: number) => void;
  /** Missing while there is nothing to undo. */
  onUndo?: () => void;
  onClose: () => void;
}

/** The whole script on the computer, as agreed in issue #9. */
export function ScriptWindow(props: ScriptWindowProps) {
  const { cinematic, editable, view, onUndo, onClose } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const { cues, showCues, toggleCues } = useCues(scroller);
  const rows = useRows(cinematic, props.editing, { onCue: showCues, onGo: props.onGo });
  /** The shot whose picture is shown large. */
  const [enlarged, setEnlarged] = useState<Shot>();
  /** Read until Edit is pressed, as on the phone. */
  const [changing, setChanging] = useState(false);
  const Frame = view === 'beside' ? Beside : Middle;

  return (
    <>
      <Frame onClose={onClose}>
        <div className={css.top}>
          <h2>Script</h2>
          {/* Beside the picture, the one in the top bar can be reached. */}
          {editable && view === 'middle' && (
            <button
              type="button"
              className={css.action}
              aria-label="Undo"
              title="Undo (Ctrl+Z)"
              disabled={!onUndo}
              onClick={onUndo}
            >
              <Icon name="undo" />
            </button>
          )}
          {editable && rows.entries.length > 0 && (
            <button
              type="button"
              className={css.edit}
              aria-label="Edit"
              title="Edit"
              aria-pressed={changing}
              onClick={() => {
                rows.choose(undefined);
                setChanging(!changing);
              }}
            >
              <Icon name={changing ? 'check' : 'edit'} />
            </button>
          )}
          {rows.entries.length > 0 && (
            <button
              type="button"
              className={css.action}
              aria-pressed={cues}
              onClick={() => {
                // The chosen row may be one of those that go away.
                props.editing.setOpen(undefined);
                toggleCues();
              }}
            >
              <span className={css.box}>{cues && <Icon name="check" size={12} />}</span>
              Cues
            </button>
          )}
          <ViewSwitch
            name="Script view"
            views={[
              { view: 'middle', icon: 'middle', label: 'In the middle' },
              { view: 'beside', icon: 'beside', label: 'Beside the picture' },
            ]}
            chosen={view}
            onChoose={props.onView}
          />
          <CloseButton onClose={onClose} />
        </div>
        {rows.entries.length > 0 ? (
          <Script {...props} editable={editable && changing} rows={rows} cues={cues} scroller={scroller} onPicture={setEnlarged} />
        ) : (
          <div className={css.empty}>
            <h3>This script is empty</h3>
            <p>Write the first line here. Pictures, sounds and more chapters can be added as you go.</p>
            <Button
              main
              onClick={() => {
                setChanging(true);
                rows.start(startScript(cinematic));
              }}
            >
              Start writing
            </Button>
          </div>
        )}
      </Frame>
      <Questions rows={rows} lines={cinematic.lines} />
      {enlarged && (
        <Enlarged name={`Picture ${enlarged.id}`} onClose={() => setEnlarged(undefined)}>
          <ShotPicture palette={enlarged.palette} picture={pictureOf(cinematic.pictures, enlarged)} whole />
        </Enlarged>
      )}
    </>
  );
}

interface FrameProps {
  onClose: () => void;
  children: ReactNode;
}

function Beside({ children }: FrameProps) {
  return (
    <section className={css.beside} aria-label="Script">
      {children}
    </section>
  );
}

function Middle({ onClose, children }: FrameProps) {
  return (
    <LargeWindow name="Script" written className={css.middle} onClose={onClose}>
      {children}
    </LargeWindow>
  );
}

interface ScriptProps extends ScriptWindowProps {
  /** Also false until Edit is pressed. */
  editable: boolean;
  rows: Rows;
  cues: boolean;
  scroller: RefObject<HTMLDivElement | null>;
  onPicture: (shot: Shot) => void;
}

/** The chapters and the rows. Drawn anew in the other view, where it goes to the current row again. */
function Script({ cinematic, editable, view, time, playing, onSeek, rows, cues, scroller, onPicture }: ScriptProps) {
  const { entries, open, opened, writing } = rows;
  const scenes = useMemo(() => toScript(cinematic), [cinematic]);
  /** Where in the whole script each scene begins. */
  const firsts = useMemo(
    () => scenes.map((_, index) => listEntries(scenes.slice(0, index)).length),
    [scenes],
  );
  const here = open ?? rowAtTime(entries, time, cues);
  const current = Math.max(0, scenes.findLastIndex(({ chapter }) => chapter && chapter.start <= time));

  const { carried, hand } = useCarry(scroller, editable, cinematic, rows.move);

  // The rows are not drawn again while it plays, so what they call has to find the newest state.
  const act = {
    tap(at: number, event: MouseEvent) {
      const left = at === open && writing && !(document.activeElement instanceof HTMLTextAreaElement);
      if (!editable) rows.choose(at);
      // The cursor had gone somewhere else meanwhile.
      else if (left) rows.write(at, tappedLetter(event));
      else rows.tap(at, event);
    },
    label: rows.askLabel,
  };
  const latest = useRef(act);
  useLayoutEffect(() => {
    latest.current = act;
  });
  const stable = useMemo(
    () => ({
      onTap: (at: number, event: MouseEvent) => latest.current.tap(at, event),
      onLabel: (at: number) => latest.current.label(at),
    }),
    [],
  );

  const chosen: Chosen | undefined =
    editable && open !== undefined && opened
      ? {
          words: writing && (
            <WordsField
              value={wordsOf(opened)}
              hint={hints[opened.kind]}
              cursor={rows.cursor}
              single={opened.kind === 'chapter'}
              onChange={(text) => rows.setWords(open, text)}
            />
          ),
          tools: <RowTools small tools={rows.toolsOf(open, true)} />,
        }
      : undefined;

  const last = useRef<{ time: number; playing: boolean; here?: number; open?: number; cinematic: Cinematic }>(undefined);
  useEffect(() => {
    const before = last.current;
    last.current = { time, playing, here, open, cinematic };
    const element = scroller.current;
    const rowAt = (at: number | undefined) => element?.querySelector(`[${PLACE}="${at}"]`);
    const row = rowAt(here);
    if (!element || !row) return;
    const screen = element.getBoundingClientRect();
    const seen = (one: Element) => {
      const { top, bottom } = one.getBoundingClientRect();
      return bottom > screen.top && top < screen.bottom;
    };
    // The last step to the end is still the clock, although it has stopped by then.
    const running = playing || Boolean(before?.playing);
    const jumped = !before || hasJumped(before.time, time, running);
    const changed = open !== undefined && (open !== before?.open || cinematic !== before.cinematic);
    // While it plays the script follows, unless somebody has scrolled away to read something else.
    const was = before && before.here !== here ? rowAt(before.here) : undefined;
    const follows = running && was && seen(was);
    if (!jumped && !changed && !follows) return;
    if (seen(row)) {
      const field = row.querySelector('textarea');
      const read = field ? field.selectionEnd / Math.max(1, field.value.length) : 0;
      const by = scrollToShow(row.getBoundingClientRect(), screen, read);
      // A heading stays at the very top by itself.
      element.scrollBy(0, entries[here!]?.kind === 'chapter' ? Math.max(0, by) : by);
    } else {
      element.scrollBy(0, row.getBoundingClientRect().top - screen.top - screen.height / 4);
    }
  }, [time, playing, here, open, cinematic, entries, scroller]);

  // Many chapters do not all fit. `scrollIntoView` could move the page as well.
  const chapters = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const list = chapters.current;
    const button = list?.querySelector('[aria-current]');
    if (!list || !button) return;
    list.scrollBy(0, scrollToShow(button.getBoundingClientRect(), list.getBoundingClientRect(), 0));
  }, [current, scenes]);

  const jump = (index: number) => {
    const element = scroller.current;
    const section = element?.querySelectorAll<HTMLElement>(':scope > section')[index];
    const { chapter } = scenes[index] ?? {};
    if (!element || !section || !chapter) return;
    element.scrollTo(0, section.offsetTop);
    onSeek(chapter.start);
  };

  return (
    <div className={css.body}>
      <nav className={css.chapters} ref={chapters} aria-label="Chapters">
        {scenes.map((scene, index) => (
          <ChapterButton
            key={scene.number ?? 'before'}
            scene={scene}
            named={view === 'middle'}
            current={index === current}
            onClick={() => jump(index)}
          />
        ))}
      </nav>
      <div className={`${css.rows} ${listLook(editable, carried !== undefined)}`} ref={scroller}
        {...hand}
        onMouseDown={(event) => {
          if (keepsCursor(event.target)) event.preventDefault();
        }}
      >
        {scenes.map((scene, index) => {
          const first = firsts[index]!;
          const end = firsts[index + 1] ?? entries.length;
          const own = (at: number | undefined) =>
            at !== undefined && at >= first && at < end ? at : undefined;
          return (
            <SceneRows
              key={scene.number ?? 'before'}
              wide
              scene={scene}
              pictures={cinematic.pictures}
              cues={cues}
              first={first}
              open={editable ? own(open) : undefined}
              chosen={own(open) === undefined ? undefined : chosen}
              here={own(here)}
              carried={own(carried)}
              onTap={stable.onTap}
              onLabel={editable ? stable.onLabel : undefined}
              // Beside the picture, a click goes to the shot, which shows it large already.
              onPicture={view === 'middle' ? onPicture : undefined}
            />
          );
        })}
        {!cues && cinematic.lines.length === 0 && (
          <p className={css.noLines}>No spoken lines yet. Turn on Cues to see the pictures and sounds.</p>
        )}
      </div>
    </div>
  );
}

interface ChapterButtonProps {
  scene: Scene;
  /** With its name and times, where there is room for them. */
  named: boolean;
  current: boolean;
  onClick: () => void;
}

function ChapterButton({ scene: { chapter, number }, named, current, onClick }: ChapterButtonProps) {
  if (!chapter) return null;
  const title = chapter.title || 'Untitled';
  return (
    <button
      type="button"
      title={named ? undefined : title}
      aria-label={`${number} ${title}`}
      aria-current={current ? 'location' : undefined}
      onClick={onClick}
    >
      <span className={css.number}>{number}</span>
      {named && (
        <span className={css.name}>
          <b>{title}</b>
          <small>{range(chapter)}</small>
        </span>
      )}
    </button>
  );
}
