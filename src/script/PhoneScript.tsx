import { type CSSProperties, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { keyed } from '../data/belonging';
import type { Cinematic } from '../data/cinematic';
import { ConflictWindow } from '../library/ConflictWindow';
import { ALL_CINEMATICS } from '../lib/address';
import { useVisibleArea } from '../lib/visibleArea';
import { Button } from '../parts/Button';
import { Icon } from '../parts/Icon';
import { RoundButton } from '../parts/RoundButton';
import { SaveStatus } from '../parts/SaveStatus';
import { PhonePicture } from '../pictures/PhonePicture';
import { Refused } from '../pictures/Refused';
import { UploadMessage } from '../pictures/UploadMessage';
import { useUploads } from '../pictures/useUploads';
import type { Item } from '../saving/studio';
import { useHistory } from '../saving/useHistory';
import { RowTools, WordsField } from './OpenRow';
import css from './PhoneScript.module.css';
import { Questions } from './Questions';
import { type Chosen, OPEN, SceneRows, hints, listLook } from './Rows';
import { startScript } from './edit';
import { scrollToShow, sectionOnScreen } from './place';
import { listEntries, toScript, wordsOf } from './script';
import { PLACE, useCarry } from './useCarry';
import { useCues } from './useCues';
import { useEditing } from './useEditing';
import { useRows } from './useRows';

/** The whole script on a phone: layout F in issue #1, changed in an edit mode as agreed in #8. */
export function PhoneScript({ item, safe }: { item: Item; safe: boolean }) {
  const cinematic = item.data;
  const scenes = useMemo(() => toScript(cinematic), [cinematic]);
  const [current, setCurrent] = useState(0);
  const view = useRef<HTMLElement>(null);
  const numbers = useRef<HTMLElement>(null);
  /** Where a tap on a number led. Near the end the chapter cannot reach the top, but it was chosen. */
  const jumpedTo = useRef<number>(undefined);
  const { cues, showCues, toggleCues } = useCues(view);

  const history = useHistory<undefined>(item);
  const rows = useRows(cinematic, useEditing(cinematic, history, undefined), { onCue: showCues });
  const { entries, open, opened, writing, question, ask, choose } = rows;
  const [editing, setEditing] = useState(false);
  const [settling, setSettling] = useState(false);

  const change = (next: Cinematic, written?: string, keep?: (before: Cinematic) => Cinematic) =>
    history.change(next, undefined, written, keep) !== 'refused';
  const uploads = useUploads(item.id, cinematic, change);
  /** The `key` of the shot whose picture is open. */
  const [pictured, setPictured] = useState<string>();
  const shot = pictured === undefined ? undefined : keyed(cinematic.shots).find(({ key }) => key === pictured);

  const area = useVisibleArea();
  // Where the browser lays the keyboard over the page, instead of making room for it.
  const covered = writing && area ? Math.max(0, window.innerHeight - area.height) : 0;

  const toggleEditing = () => {
    choose(undefined);
    setEditing(!editing);
  };
  const undo = () => {
    if (history.undo()) choose(undefined);
  };

  const { carried, hand } = useCarry(view, editing, cinematic, rows.move);

  /** Without a chosen row it goes below the last one on screen. */
  const addHere = () => {
    const screen = view.current?.getBoundingClientRect();
    const all = [...(view.current?.querySelectorAll(`[${PLACE}]`) ?? [])];
    const seen = all.findLast((row) => screen && row.getBoundingClientRect().bottom <= screen.bottom);
    const below = open ?? Number((seen ?? all[0])?.getAttribute(PLACE) ?? entries.length - 1);
    ask({ about: 'kind', below });
  };

  const chosen: Chosen | undefined =
    editing && open !== undefined && opened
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
          tools: <RowTools tools={rows.toolsOf(open)} />,
        }
      : undefined;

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
            <button type="button" aria-label="Undo" disabled={!history.canUndo} onClick={undo}>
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
          <button type="button" className={css.cues} aria-pressed={cues} onClick={() => {
              choose(undefined);
              toggleCues();
            }}>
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
      {!shot && <Refused uploads={uploads} failed={[...uploads.uploads.filter((one) => one.failed), ...uploads.failedSounds]} />}
      {scenes.length > 0 ? (
        <main
          className={`${css.view} ${editing ? css.room : ''} ${listLook(editing, carried !== undefined)}`}
          ref={view}
          onScroll={findCurrent}
          {...hand}
        >
          {scenes.map((scene, index) => (
            <SceneRows
              key={scene.number ?? 'before'}
              scene={scene}
              pictures={cinematic.pictures}
              cues={cues}
              first={listEntries(scenes.slice(0, index)).length}
              open={editing ? open : undefined}
              chosen={chosen}
              here={editing ? open : undefined}
              carried={carried}
              onTap={editing ? rows.tap : undefined}
              onLabel={rows.askLabel}
              onPicture={
                item.sample
                  ? undefined
                  : (one) => {
                      choose(undefined);
                      setPictured(keyed(cinematic.shots)[cinematic.shots.indexOf(one)]?.key);
                    }
              }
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
              rows.start(startScript(cinematic));
            }}>
            Start writing
          </Button>
        </main>
      )}
      {editing && scenes.length > 0 && !writing && !question && carried === undefined && (
        <RoundButton icon="plus" label="Add" onClick={addHere} />
      )}
      <Questions rows={rows} lines={cinematic.lines} />
      {shot && (
        <PhonePicture
          key={shot.key}
          id={item.id}
          cinematic={cinematic}
          shot={shot}
          uploads={uploads}
          onChange={change}
          onWritten={history.stopWriting}
          onUndo={history.canUndo ? undo : undefined}
          onClose={() => setPictured(undefined)}
        />
      )}
      <UploadMessage uploads={uploads} state={item.state} safe={safe} />
      {settling && <ConflictWindow item={item} onClose={() => setSettling(false)} />}
    </div>
  );
}
