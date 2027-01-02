import { type ComponentProps, type MouseEvent, type PointerEvent, type ReactNode, memo, useLayoutEffect, useRef, useState } from 'react';

import { type Cinematic, type Span, soundPieces } from '../data/cinematic';
import { followPlayhead } from '../lib/follow';
import { DEFAULT_SCALE, rulerStep, zoomBy } from '../lib/scale';
import { scrub } from '../lib/scrub';
import { clamp, formatClock, secondsOf } from '../lib/time';
import type { Playback } from '../lib/usePlayback';
import { hitWave, speechWave, steadyWave } from '../lib/waveform';
import { Icon } from '../parts/Icon';
import { notBuilt } from '../parts/notBuilt';
import { ShotPicture } from '../parts/ShotPicture';
import { pictureOf } from '../pictures/pictures';
import { type Place, type Scene, timeOf } from './shots';
import css from './Timeline.module.css';
import { EDGE, SHOT, useShotDrag } from './useShotDrag';
import { nameOfChapter, numberOf } from './words';

/** What a chapter's number says about itself: its place. */
const CHAPTER = 'data-chapter';

const WHEEL_LINE = 16;
/** Widths in pixels, used to leave out a time that a chapter flag would cover. */
const TIME_WIDTH = 50;
const FLAG_WIDTH = 26;
/** Shots touch, so each reaches over the border of the next. Otherwise the line would be double. */
const SHARED_BORDER = 1;
/** From this width on, a shot also shows its title. */
const ROOM_FOR_TITLE = 150;

interface TimelineProps {
  cinematic: Cinematic;
  scenes: Scene[];
  /** The voice lines that are heard together with another one. */
  overlaps: Set<number>;
  playback: Playback;
  /** The sample is only looked at. */
  editable: boolean;
  /** The chosen shot, unless a chapter is chosen. */
  shot: string | undefined;
  chapter: number | undefined;
  /** The shot whose length is being dragged. */
  stretched: string | undefined;
  /** The shot that a file from the computer is held over. */
  dropOn: string | undefined;
  /** A shot was clicked at this moment. */
  onShot: (time: number) => void;
  onChapter: (at: number) => void;
  onAddShot: () => void;
  onAddChapter: () => void;
  onDragStart: () => void;
  onMove: (shot: string, place: Place) => void;
  onStretch: (shot: string, length: number | undefined) => void;
  onLength: (shot: string, length: number) => void;
}

export function Timeline(props: TimelineProps) {
  const { cinematic, scenes, overlaps, playback, editable, shot, chapter, stretched } = props;
  const { time, playing, seek } = playback;
  const [scale, setScale] = useState(DEFAULT_SCALE);
  /** While a length is dragged the timeline gets no narrower, or it would slide under the pointer. */
  const [widest, setWidest] = useState(cinematic.duration);
  const length = stretched ? Math.max(widest, cinematic.duration) : cinematic.duration;
  if (length !== widest) setWidest(length);
  const view = useRef<HTMLDivElement>(null);
  const previousTime = useRef(time);
  /** The newest zoom, which several quick wheel movements can change before the next redraw. */
  const nextScale = useRef(scale);
  /** The moment under the pointer, kept in place while zooming. */
  const anchor = useRef<{ time: number; x: number } | null>(null);

  // React's own wheel handler cannot stop the page from scrolling, so this one is attached by hand.
  useLayoutEffect(() => {
    const element = view.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      const sideways = event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (sideways) return;
      event.preventDefault();
      const x = event.clientX - element.getBoundingClientRect().left;
      // Until the redraw the view still shows `scale`, so the moment is worked out from that.
      anchor.current = { time: (element.scrollLeft + x) / scale, x };
      const pixels = event.deltaY * (event.deltaMode === 1 ? WHEEL_LINE : 1);
      nextScale.current = zoomBy(nextScale.current, pixels);
      setScale(nextScale.current);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [scale]);

  useLayoutEffect(() => {
    if (!view.current || !anchor.current) return;
    view.current.scrollLeft = anchor.current.time * scale - anchor.current.x;
    anchor.current = null;
  }, [scale]);

  useLayoutEffect(() => {
    const from = previousTime.current;
    previousTime.current = time;
    if (!view.current || from === time) return;
    const { scrollLeft, clientWidth: width } = view.current;
    const target = followPlayhead({ from, to: time, playing, scale, scrollLeft, width });
    if (target !== undefined) view.current.scrollLeft = target;
  }, [time, playing, scale]);

  const { carried, hand, timeAt, wasDrag } = useShotDrag(view, {
    scenes,
    scale,
    onStart: props.onDragStart,
    onMove: props.onMove,
    onStretch: props.onStretch,
    onLength: props.onLength,
  });
  const scrubbing = scrub((x) => seek(x / scale));
  const press = (event: PointerEvent<HTMLElement>) => {
    const onShot = hand.onPointerDown(event);
    if (editable && (onShot || (event.target as Element).closest(`[${CHAPTER}]`))) return;
    scrubbing.onPointerDown(event);
  };
  const click = (event: MouseEvent) => {
    const fromKeyboard = event.detail === 0;
    if (!editable || (!fromKeyboard && wasDrag())) return;
    const target = event.target as Element;
    const number = target.closest(`[${CHAPTER}]`);
    if (number) return props.onChapter(Number(number.getAttribute(CHAPTER)));
    const key = target.closest(`[${SHOT}]`)?.getAttribute(SHOT);
    const clicked = scenes.flatMap(({ shots }) => shots).find((one) => one.key === key);
    if (!clicked) return;
    const { start, duration } = clicked;
    // From the keyboard there is no place, so it is the start.
    props.onShot(fromKeyboard ? start : clamp(timeAt(event.clientX), start, start + duration - 0.01));
  };
  const landing = carried?.place;

  return (
    <section className={css.timeline} aria-label="Timeline">
      <Labels
        onAddShot={editable ? props.onAddShot : undefined}
        onAddChapter={editable ? props.onAddChapter : undefined}
      />
      <div className={css.view} ref={view}>
        <div
          className={css.lanes}
          style={{ width: length * scale }}
          onPointerDown={press}
          onPointerMove={(event) => {
            hand.onPointerMove(event);
            scrubbing.onPointerMove(event);
          }}
          onPointerUp={hand.onPointerUp}
          onPointerCancel={hand.onPointerCancel}
          onClick={click}
        >
          <Lanes
            cinematic={cinematic}
            scenes={scenes}
            overlaps={overlaps}
            scale={scale}
            editable={editable}
            shot={shot}
            chapter={chapter}
            stretched={stretched}
            lifted={carried?.shot.key}
            dropOn={props.dropOn}
          />
          {landing && <div className={css.landing} style={{ left: timeOf(scenes, landing) * scale }} />}
          <div className={css.playhead} style={{ left: time * scale }} />
        </div>
      </div>
      {carried && (
        <div className={css.carried} style={{ left: carried.x, top: carried.y }}>
          <ShotPicture
            palette={carried.shot.palette}
            picture={pictureOf(cinematic.pictures, carried.shot)}
            className={css.carriedPicture}
          />
          <span>{landing ? `To chapter ${numberOf(landing.chapter)}` : 'Drop on the timeline'}</span>
        </div>
      )}
    </section>
  );
}

interface LabelsProps {
  /** Missing where nothing can be added. */
  onAddShot?: () => void;
  onAddChapter?: () => void;
}

function Labels({ onAddShot, onAddChapter }: LabelsProps) {
  return (
    <div className={css.labels}>
      <Label row={css.ruler} add="Add chapter" onAdd={onAddChapter} />
      <Label row={css.shots} name="Shots" add="Add shot" onAdd={onAddShot} />
      <Label row={css.track} name="Voices" add="Add voice clip" expandable />
      <Label row={css.track} name="Subtitles" add="Add subtitle" />
      <Label row={css.track} name="Music" add="Add music clip" />
      <Label row={css.track} name="Ambience" add="Add ambience clip" />
      <Label row={css.track} name="Effects" add="Add effect clip" />
    </div>
  );
}

interface LabelProps {
  row: string | undefined;
  /** Left out for the chapters, whose row is the ruler. */
  name?: string;
  add: string;
  expandable?: boolean;
  onAdd?: () => void;
}

function Label({ row, name, add, expandable, onAdd }: LabelProps) {
  return (
    <div className={`${row} ${css.label}`}>
      {name}
      {expandable && (
        <button type="button" className={css.expand} aria-label={`Expand ${name}`} {...notBuilt}>
          <Icon name="expand" size={8} />
        </button>
      )}
      <button type="button" className={css.add} aria-label={add} {...(onAdd ? { onClick: onAdd, title: add } : notBuilt)}>
        +
      </button>
    </div>
  );
}

interface LanesProps {
  cinematic: Cinematic;
  scenes: Scene[];
  overlaps: Set<number>;
  scale: number;
  editable: boolean;
  shot: string | undefined;
  chapter: number | undefined;
  stretched: string | undefined;
  /** The shot that is being carried to another place. */
  lifted: string | undefined;
  dropOn: string | undefined;
}

/** Everything that stays still while the playhead moves, so it is not redrawn on every frame. */
const Lanes = memo(function Lanes(props: LanesProps) {
  const { cinematic, scenes, overlaps, scale, editable, shot: chosen, chapter, stretched, lifted, dropOn } = props;
  const { lines, music, ambience, effects, duration, pictures } = cinematic;
  const place = (span: Span) => ({ left: span.start * scale, width: span.duration * scale });
  const shots = scenes.flatMap((scene) => scene.shots);
  // Music and ambience stay in place when the pictures before its end get fewer. What lies past the end waits.
  const heard = <T extends Span>(clips: T[]) =>
    clips
      .filter(({ start }) => start < duration)
      .map((clip) => ({ ...clip, duration: Math.min(clip.duration, duration - clip.start) }));
  const step = rulerStep(scale);
  const marks = Array.from(
    { length: Math.ceil(duration / step.label) },
    (_, index) => index * step.label,
  ).filter((mark) =>
    scenes.every(({ start }) => {
      const distance = (start - mark) * scale;
      return distance <= -FLAG_WIDTH || distance >= TIME_WIDTH;
    }),
  );

  return (
    <>
      <div className={css.ruler} style={{ backgroundSize: `${step.tick * scale}px 6px` }}>
        {marks.map((mark) => (
          <span key={mark} className={css.mark} style={{ left: mark * scale }}>
            {formatClock(mark)}
          </span>
        ))}
      </div>

      <div className={css.shots}>
        {shots.map((shot) => (
          <ShotTile
            key={shot.key}
            className={`${css.shot} ${shot.key === chosen ? css.current : ''} ${shot.key === lifted ? css.lifted : ''} ${shot.key === dropOn ? css.dropOn : ''}`}
            style={{ ...place(shot), width: shot.duration * scale + SHARED_BORDER }}
            title={`${shot.id} ${shot.title || 'Untitled'} · ${secondsOf(shot.duration)} s`}
            {...(editable ? { [SHOT]: shot.key } : {})}
          >
            <ShotPicture palette={shot.palette} picture={pictureOf(pictures, shot)} className={css.thumbnail} />
            <span>{shot.id}</span>
            {shot.duration * scale > ROOM_FOR_TITLE && <span className={css.shotTitle}>{shot.title}</span>}
            {shot.key === stretched && <span className={css.length}>{secondsOf(shot.duration)} s</span>}
            {editable && <span className={css.edge} title="Drag to change the length" {...{ [EDGE]: '' }} />}
          </ShotTile>
        ))}
      </div>

      <div className={css.track}>
        {lines.map((line, index) => (
          <Clip
            key={index}
            look={`${css.voice} ${overlaps.has(index) ? css.overlapping : ''}`}
            style={place(line)}
            wave={speechWave}
          >
            {line.speaker}
          </Clip>
        ))}
      </div>
      <div className={css.track}>
        {lines.map((line, index) => (
          <Clip key={index} look={css.subtitle} style={place(line)}>
            {line.text}
          </Clip>
        ))}
      </div>
      <div className={css.track}>
        {heard(soundPieces(music)).map((clip, index) => (
          <Clip key={index} look={css.music} style={place(clip)} wave={steadyWave}>
            {clip.name}
          </Clip>
        ))}
      </div>
      <div className={css.track}>
        {heard(soundPieces(ambience)).map((clip, index) => (
          <Clip key={index} look={css.ambience} style={place(clip)} wave={steadyWave}>
            {clip.name}
          </Clip>
        ))}
      </div>
      <div className={css.track}>
        {heard(effects).map((clip, index) => (
          <Clip key={index} look={css.effect} style={place(clip)} wave={hitWave}>
            {clip.name}
          </Clip>
        ))}
      </div>

      {scenes.slice(1).map(({ start }, index) => (
        <span key={index} className={css.boundary} style={{ left: start * scale }} />
      ))}
      {scenes.map((scene, index) => (
        <button
          key={index}
          type="button"
          className={`${css.flag} ${index === chapter ? css.chosenFlag : ''}`}
          style={{ left: scene.start * scale }}
          title={scene.title || undefined}
          aria-label={`Chapter ${nameOfChapter(scene, index)}`}
          disabled={!editable}
          {...{ [CHAPTER]: index }}
        >
          {numberOf(index)}
        </button>
      ))}
    </>
  );
});

/** A button where it can be chosen, and only a picture of the shot in the sample. */
function ShotTile({ children, ...rest }: ComponentProps<'button'>) {
  return SHOT in rest ? (
    <button type="button" {...rest}>
      {children}
    </button>
  ) : (
    <div className={rest.className} style={rest.style} title={rest.title}>
      {children}
    </div>
  );
}

interface ClipProps {
  look: string | undefined;
  style: { left: number; width: number };
  wave?: string;
  children: ReactNode;
}

function Clip({ look, style, wave, children }: ClipProps) {
  return (
    <div className={`${css.clip} ${look}`} style={style}>
      <span className={css.clipName}>{children}</span>
      {wave && <span className={css.wave} style={{ maskImage: wave }} />}
    </div>
  );
}
