import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { Cinematic, Span } from '../data/cinematic';
import { ALL_CINEMATICS, cinematicAddress } from '../lib/address';
import { formatClock } from '../lib/time';
import { Icon } from '../parts/Icon';
import { ShotPicture } from '../parts/ShotPicture';
import { SAMPLE_ID } from '../saving/studio';
import css from './PhoneScript.module.css';
import { rowBeingRead, sectionOnScreen } from './place';
import { type Row, type Scene, toScript } from './script';

/** What stays on screen whether or not the cues are shown. */
const STAYS = 'data-stays';

/** The whole script on a phone, for reading: layout F in issue #1. */
export function PhoneScript({ cinematic }: { cinematic: Cinematic }) {
  const scenes = useMemo(() => toScript(cinematic), [cinematic]);
  const [cues, setCues] = useState(true);
  const [current, setCurrent] = useState(0);
  const view = useRef<HTMLElement>(null);
  const numbers = useRef<HTMLElement>(null);
  /** Where a tap on a number led. Near the end the chapter cannot reach the top, but it was chosen. */
  const jumpedTo = useRef<number>(undefined);
  /** The row being read and its place, kept while the cues around it come and go. */
  const reading = useRef<{ row: Element; top: number }>(undefined);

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

  return (
    <div className={css.script}>
      <header className={css.top}>
        <a href={ALL_CINEMATICS} className={css.back} aria-label="All cinematics">
          <Icon name="back" size={16} />
        </a>
        <h1 className={css.title}>
          Script <span className={css.name}>{cinematic.name}</span>
        </h1>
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
          {scenes.map((scene) => (
            <SceneRows key={scene.number ?? 'before'} scene={scene} cues={cues} />
          ))}
          {!cues && cinematic.lines.length === 0 && (
            <p className={css.noLines}>No spoken lines yet. Turn on Cues to see the pictures and sounds.</p>
          )}
        </main>
      ) : (
        <main className={css.empty}>
          <h2>This script is empty</h2>
          <p>
            Chapters, pictures, lines and sounds will show here. They cannot be written in the studio
            yet; that is being built next. Until then, look at the sample to see how a script reads.
          </p>
          <a href={cinematicAddress(SAMPLE_ID)}>Open the sample</a>
        </main>
      )}
    </div>
  );
}

/** The length is counted between the shown times, so the two always agree. */
function range({ start, duration }: Span) {
  const end = start + duration;
  const length = Math.floor(end) - Math.floor(start);
  return `${formatClock(start)}–${formatClock(end)} · ${length} s`;
}

function SceneRows({ scene: { chapter, number, rows }, cues }: { scene: Scene; cues: boolean }) {
  const shown = cues ? rows : rows.filter(({ kind }) => kind === 'line');
  return (
    <section>
      {chapter && (
        <div className={css.heading} {...{ [STAYS]: true }}>
          <span className={css.number}>{number}</span>
          <h2>{chapter.title}</h2>
          <span className={css.range}>{range(chapter)}</span>
        </div>
      )}
      {shown.length > 0 && (
        <div className={css.rows}>
          {shown.map((row) => (
            <ScriptRow key={`${row.kind} ${rows.indexOf(row)}`} row={row} />
          ))}
        </div>
      )}
    </section>
  );
}

const soundNames = { music: 'Music', ambience: 'Ambience', effect: 'Effect' };

function ScriptRow({ row }: { row: Row }) {
  if (row.kind === 'line') {
    const { speaker, text } = row.item;
    const narrator = speaker === 'Narrator' ? css.narrator : '';
    return (
      <div className={css.line} {...{ [STAYS]: true }}>
        <Words label={<span className={narrator}>{speaker}</span>}>{text}</Words>
      </div>
    );
  }
  if (row.kind === 'picture') {
    return (
      <div className={`${css.cue} ${css.picture}`}>
        <ShotPicture palette={row.item.palette} className={css.thumbnail} />
        <Words label={`Picture ${row.item.id}`}>{range(row.item)}</Words>
      </div>
    );
  }
  return (
    <div className={`${css.cue} ${css[row.kind]}`}>
      <Words label={soundNames[row.kind]}>{row.item.name}</Words>
    </div>
  );
}

function Words({ label, children }: { label: ReactNode; children: string }) {
  return (
    <div className={css.words}>
      <div className={css.label}>{label}</div>
      <p>{children}</p>
    </div>
  );
}
