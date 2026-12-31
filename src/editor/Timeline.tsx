import { Fragment, type ReactNode, memo, useLayoutEffect, useRef, useState } from 'react';

import { type Cinematic, type Span, lastStarted } from '../data/cinematic';
import { followPlayhead } from '../lib/follow';
import { DEFAULT_SCALE, rulerStep, zoomBy } from '../lib/scale';
import { scrub } from '../lib/scrub';
import { formatClock } from '../lib/time';
import type { Playback } from '../lib/usePlayback';
import { hitWave, speechWave, steadyWave } from '../lib/waveform';
import { Icon } from './Icon';
import { notBuilt } from './notBuilt';
import { ShotPicture } from './ShotPicture';
import css from './Timeline.module.css';

const WHEEL_LINE = 16;
/** Widths in pixels, used to leave out a time that a chapter flag would cover. */
const TIME_WIDTH = 50;
const FLAG_WIDTH = 26;
/** Shots touch, so each reaches over the border of the next. Otherwise the line would be double. */
const SHARED_BORDER = 1;

export function Timeline({ cinematic, playback }: { cinematic: Cinematic; playback: Playback }) {
  const { time, playing, seek } = playback;
  const [scale, setScale] = useState(DEFAULT_SCALE);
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

  return (
    <section className={css.timeline} aria-label="Timeline">
      <Labels />
      <div className={css.view} ref={view}>
        <div
          className={css.lanes}
          style={{ width: cinematic.duration * scale }}
          {...scrub((x) => seek(x / scale))}
        >
          <Lanes
            cinematic={cinematic}
            scale={scale}
            currentShot={lastStarted(cinematic.shots, time)?.id}
          />
          <div className={css.playhead} style={{ left: time * scale }} />
        </div>
      </div>
    </section>
  );
}

function Labels() {
  return (
    <div className={css.labels}>
      <Label row={css.ruler} add="Add chapter" />
      <Label row={css.shots} name="Shots" add="Add shot" />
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
}

function Label({ row, name, add, expandable }: LabelProps) {
  return (
    <div className={`${row} ${css.label}`}>
      {expandable ? (
        <button type="button" className={css.expand} aria-label={`Expand ${name}`} {...notBuilt}>
          <Icon name="expand" size={8} />
        </button>
      ) : (
        <span className={css.expand} />
      )}
      {name}
      <button type="button" className={css.add} aria-label={add} {...notBuilt}>
        +
      </button>
    </div>
  );
}

interface LanesProps {
  cinematic: Cinematic;
  scale: number;
  currentShot: string | undefined;
}

/** Everything that stays still while the playhead moves, so it is not redrawn on every frame. */
const Lanes = memo(function Lanes({ cinematic, scale, currentShot }: LanesProps) {
  const { chapters, shots, lines, music, ambience, effects, duration } = cinematic;
  const place = (span: Span) => ({ left: span.start * scale, width: span.duration * scale });
  const step = rulerStep(scale);
  const marks = Array.from(
    { length: Math.ceil(duration / step.label) },
    (_, index) => index * step.label,
  ).filter((mark) =>
    chapters.slice(1).every(({ start }) => {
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
          <div
            key={shot.id}
            className={`${css.shot} ${shot.id === currentShot ? css.current : ''}`}
            style={{ ...place(shot), width: shot.duration * scale + SHARED_BORDER }}
          >
            <ShotPicture palette={shot.palette} className={css.thumbnail} />
            {shot.id}
          </div>
        ))}
      </div>

      <div className={css.track}>
        {lines.map((line) => (
          <Clip key={line.start} look={css.voice} style={place(line)} wave={speechWave}>
            {line.speaker}
          </Clip>
        ))}
      </div>
      <div className={css.track}>
        {lines.map((line) => (
          <Clip key={line.start} look={css.subtitle} style={place(line)}>
            {line.text}
          </Clip>
        ))}
      </div>
      <div className={css.track}>
        {music.map((clip) => (
          <Clip key={clip.start} look={css.music} style={place(clip)} wave={steadyWave}>
            {clip.name}
          </Clip>
        ))}
      </div>
      <div className={css.track}>
        {ambience.map((clip) => (
          <Clip key={clip.start} look={css.ambience} style={place(clip)} wave={steadyWave}>
            {clip.name}
          </Clip>
        ))}
      </div>
      <div className={css.track}>
        {effects.map((clip) => (
          <Clip key={clip.start} look={css.effect} style={place(clip)} wave={hitWave}>
            {clip.name}
          </Clip>
        ))}
      </div>

      {chapters.slice(1).map((chapter, index) => (
        <Fragment key={chapter.start}>
          <span className={css.boundary} style={{ left: chapter.start * scale }} />
          <span className={css.flag} style={{ left: chapter.start * scale }} title={chapter.title}>
            {String(index + 2).padStart(2, '0')}
          </span>
        </Fragment>
      ))}
    </>
  );
});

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
      {wave && <span className={css.wave} style={{ backgroundImage: wave }} />}
    </div>
  );
}
