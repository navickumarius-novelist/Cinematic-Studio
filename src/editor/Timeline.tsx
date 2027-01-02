import { type ComponentProps, type KeyboardEvent, type MouseEvent, type PointerEvent, memo, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { SLACK } from '../data/belonging';
import { type Cinematic, type Line, type Sound, type SoundClip, type Span, isOutdated, soundPieces } from '../data/cinematic';
import { followPlayhead } from '../lib/follow';
import { DEFAULT_SCALE, rulerStep, zoomBy } from '../lib/scale';
import { scrub } from '../lib/scrub';
import { clamp, formatClock, formatTimecode, secondsOf } from '../lib/time';
import { PLAYS } from '../lib/playKey';
import type { Playback } from '../lib/usePlayback';
import { hitWave, speechWave, steadyWave } from '../lib/waveform';
import { Icon } from '../parts/Icon';
import { notBuilt } from '../parts/notBuilt';
import { ShotPicture } from '../parts/ShotPicture';
import { pictureOf } from '../pictures/pictures';
import { barsOf } from '../sounds/listen';
import type { Drag, Edge } from '../sounds/arrange';
import { type SoundKind, type Target, fromOf, lengthOf, soundOf, targetAt } from '../sounds/sounds';
import { type Snapping, snap, snappingOf } from '../sounds/snap';
import { useShape } from '../sounds/useShape';
import type { SoundMenuAt } from '../sounds/useChosenSound';
import { type Place, type Scene, timeOf } from './shots';
import css from './Timeline.module.css';
import { useDrag } from './useDrag';
import { EDGE, SHOT, useShotDrag } from './useShotDrag';
import { nameOfChapter, numberOf } from './words';
import { hints } from '../script/Rows';

/** What a chapter's number says about itself: its place. */
const CHAPTER = 'data-chapter';

const WHEEL_LINE = 16;
/** Widths in pixels, used to leave out a time that a chapter flag would cover. */
const TIME_WIDTH = 50;
const FLAG_WIDTH = 26;
/** Shots touch, so each reaches over the border of the next. Otherwise the line would be double. */
const SHARED_BORDER = 1;
/** What a sound on the timeline says about itself: its kind and its place in its list. */
const SOUND = 'data-sound';
/** The same for the words of a line in the row below the voices. */
const WORDS = 'data-words';
/** Which end of its sound this is, for trimming it. */
const TRIM = 'data-trim';
/** One of the rows that get taller and thinner, with the kind of sound that can be added there. */
const TRACK = 'data-track';
/** A second press this soon and this near belongs to a double-click. In milliseconds and pixels. */
const DOUBLE = { within: 500, near: 6 };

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
  /** The chosen sound, and whether its words are being written. */
  sound: Target | undefined;
  writing: boolean;
  /** A sound was clicked. `menu` says where its menu should open. */
  onSound: (clicked: ClickedSound, menu?: SoundMenuAt) => void;
  /** The free place of a row was clicked with the right button. */
  onFree: (kind: SoundKind, menu: SoundMenuAt) => void;
  onWrite: (clicked: ClickedSound) => void;
  onWords: (words: string) => void;
  onWritten: () => void;
  onAddSound: (kind: SoundKind) => void;
  /** What is being done to the chosen sound with the mouse, and not saved yet. */
  dragged: Drag | undefined;
  onSoundHold: (held: ClickedSound) => void;
  /** Undefined takes the sound back to what it was. */
  onSoundDrag: (drag: Drag | undefined) => void;
  onSoundDrop: (held: ClickedSound, drag: Drag) => void;
}

/** A sound that is dragged closer than this to something catches on it. In pixels. */
const SNAP = 8;

export interface ClickedSound {
  kind: SoundKind;
  at: number;
}

/** What was hit: the sound itself, one of its ends, or the words of a line. */
type Hit = ClickedSound & { words: boolean; edge?: Edge };

/** A sound that was taken hold of. */
interface HeldSound {
  on: Hit;
  /** The start of the sound, or its end when that is dragged, and the moment that was taken hold of. */
  origin: number;
  grabbed: number;
  /** Set once it moves. */
  snapping?: Snapping;
  drag?: Drag;
}

/** The last press among the sounds: when and where, and what it hit. */
interface Press {
  at: number;
  x: number;
  y: number;
  on?: Hit;
  /** The second one of a double-click. */
  second: boolean;
}

/** Which sound an element belongs to. */
function soundAt(target: EventTarget): Hit | undefined {
  const element = (target as Element).closest(`[${SOUND}]`);
  const [kind, at] = element?.getAttribute(SOUND)?.split(' ') ?? [];
  if (!element) return undefined;
  const edge = (target as Element).closest(`[${TRIM}]`)?.getAttribute(TRIM) as Edge | undefined;
  return { kind: kind as SoundKind, at: Number(at), words: element.hasAttribute(WORDS), ...(edge && { edge }) };
}

export function Timeline(props: TimelineProps) {
  const { cinematic, scenes, overlaps, playback, editable, shot, chapter, stretched, sound, dragged } = props;
  const { time, playing, seek } = playback;
  const [scale, setScale] = useState(DEFAULT_SCALE);
  /** While a length or a sound is dragged the timeline gets no narrower, or it would slide under the pointer. */
  const [widest, setWidest] = useState(cinematic.duration);
  const length = stretched || dragged ? Math.max(widest, cinematic.duration) : cinematic.duration;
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

  const timeAt = (x: number) => {
    const element = view.current;
    return element ? (element.scrollLeft + x - element.getBoundingClientRect().left) / scale : 0;
  };
  const { carried, hand, wasDrag } = useShotDrag(view, {
    scenes,
    timeAt,
    onStart: props.onDragStart,
    onMove: props.onMove,
    onStretch: props.onStretch,
    onLength: props.onLength,
  });
  const lanes = useRef<HTMLDivElement>(null);
  const sounds = useDrag<HeldSound>(view, {
    onStart(now, { pointerId }) {
      // Not the sound itself: while it passes others, it can become another element.
      lanes.current?.setPointerCapture(pointerId);
      pressed.current = undefined;
      const target = targetAt(cinematic, now.on.kind, now.on.at);
      now.snapping = target && snappingOf(cinematic, target, time);
      props.onSoundHold(now.on);
    },
    onFollow(now, { x }) {
      const wanted = Math.round((now.origin + timeAt(x) - now.grabbed) * 100) / 100;
      const drag = now.snapping ? snap(now.on.edge, wanted, now.snapping, SNAP / scale) : { edge: now.on.edge, time: wanted };
      if (now.drag?.time === drag.time && now.drag.at === drag.at) return;
      now.drag = drag;
      props.onSoundDrag(now.drag);
    },
    onEnd({ on, drag }, keep) {
      if (keep && drag) props.onSoundDrop(on, drag);
      else props.onSoundDrag(undefined);
    },
  });
  const holdSound = (event: PointerEvent, on: Hit) => {
    const target = targetAt(cinematic, on.kind, on.at);
    if (!target || sounds.isHeld()) return;
    const { start } = target.item;
    // What plays on past the end of the cinematic is taken hold of where it is seen to end.
    const origin = on.edge === 'end' ? Math.min(start + lengthOf(cinematic, target), cinematic.duration) : start;
    sounds.take(event, { on, origin, grabbed: timeAt(event.clientX) });
  };
  /** The pointer moves the playhead, and not a sound that was just let go. */
  const scrubs = useRef(false);
  const scrubbing = scrub((x) => seek(x / scale), { onHold: playback.hold, onRelease: playback.release });
  /**
   * The rows change their height when a sound is chosen, so the second click of a double-click can
   * land on something else. It counts for what the first one hit.
   */
  const pressed = useRef<Press>(undefined);
  const pressTrack = (event: PointerEvent): boolean => {
    const last = pressed.current;
    pressed.current = undefined;
    if (!editable || event.button !== 0 || !(event.target as Element).closest(`[${TRACK}]`)) return false;
    const { timeStamp: at, clientX: x, clientY: y } = event;
    const again =
      last && !last.second && at - last.at < DOUBLE.within && Math.hypot(x - last.x, y - last.y) < DOUBLE.near;
    pressed.current = again ? { ...last, second: true } : { at, x, y, on: soundAt(event.target), second: false };
    const { on } = pressed.current;
    if (on) holdSound(event, on);
    return again || on !== undefined;
  };
  /** Gives true when the click was on a sound. */
  const clickSound = (event: MouseEvent, fromKeyboard: boolean): boolean => {
    const press = pressed.current;
    if (!fromKeyboard && press?.second) {
      if (press.on?.words) props.onWrite(press.on);
      return true;
    }
    const on = soundAt(event.target);
    if (!on) return false;
    const isChosen = sound?.kind === on.kind && sound.at === on.at;
    if (fromKeyboard && on.words && isChosen) props.onWrite(on);
    else props.onSound(on);
    return true;
  };
  const menuAt = (event: MouseEvent) => {
    const { left, bottom } = (event.target as Element).getBoundingClientRect();
    // A key has no place, so the menu opens at the sound.
    const [x, y] = event.clientX || event.clientY ? [event.clientX, event.clientY] : [left, bottom];
    return { x, y, time: clamp(timeAt(x), 0, cinematic.duration) };
  };
  const press = (event: PointerEvent<HTMLElement>) => {
    sounds.forget();
    scrubs.current = false;
    const onShot = hand.onPointerDown(event);
    if (isField(event.target) || pressTrack(event)) return;
    if (editable && (onShot || (event.target as Element).closest(`[${CHAPTER}]`))) return;
    scrubs.current = true;
    scrubbing.onPointerDown(event);
  };
  const click = (event: MouseEvent) => {
    const fromKeyboard = event.detail === 0;
    if (!editable || isField(event.target) || (!fromKeyboard && (wasDrag() || sounds.wasDrag()))) return;
    if (clickSound(event, fromKeyboard)) return;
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
  /** Where the sound in hand caught on something. Not where there was no room for it. */
  const caught =
    sound &&
    dragged?.at !== undefined &&
    (['start', 'end'] as const).some((edge) => {
      const place = sound.item.start + (edge === 'end' ? lengthOf(cinematic, sound) : 0);
      return (dragged.edge ?? edge) === edge && Math.abs(place - dragged.at!) < SLACK;
    })
      ? dragged.at
      : undefined;

  return (
    <section className={`${css.timeline} ${sound ? css.soundChosen : ''}`} aria-label="Timeline" {...{ [PLAYS]: '' }}>
      <Labels
        tall={sound?.kind}
        onAddSound={editable ? props.onAddSound : undefined}
        onAddShot={editable ? props.onAddShot : undefined}
        onAddChapter={editable ? props.onAddChapter : undefined}
      />
      <div className={css.view} ref={view}>
        <div
          className={`${css.lanes} ${dragged ? (dragged.edge ? css.trimming : css.moving) : ''}`}
          ref={lanes}
          style={{ width: length * scale }}
          onPointerDown={press}
          onPointerMove={(event) => {
            hand.onPointerMove(event);
            sounds.hand.onPointerMove(event);
            if (scrubs.current) scrubbing.onPointerMove(event);
          }}
          onPointerUp={(event) => {
            hand.onPointerUp(event);
            sounds.hand.onPointerUp(event);
          }}
          onPointerCancel={(event) => {
            hand.onPointerCancel(event);
            sounds.hand.onPointerCancel(event);
          }}
          onLostPointerCapture={scrubbing.onLostPointerCapture}
          onClick={click}
          onContextMenu={(event) => {
            if (!editable || isField(event.target)) return;
            const on = soundAt(event.target);
            const row = (event.target as Element).closest(`[${TRACK}]`)?.getAttribute(TRACK);
            if (!on && !row) return;
            event.preventDefault();
            if (on) props.onSound(on, menuAt(event));
            else props.onFree(row as SoundKind, menuAt(event));
          }}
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
            soundKind={sound?.kind}
            soundAt={sound?.at}
          />
          {sound && props.writing && (
            <WordsField
              key={`${sound.kind} ${sound.at}`}
              target={sound}
              left={sound.item.start * scale}
              width={lengthOf(cinematic, sound) * scale}
              onWords={props.onWords}
              onDone={props.onWritten}
            />
          )}
          {sound && dragged && (
            <span className={`${css.said} ${css[`field-${sound.kind}`]}`} style={{ left: sound.item.start * scale }}>
              {dragged.edge ? `${secondsOf(lengthOf(cinematic, sound))} s` : formatTimecode(sound.item.start)}
            </span>
          )}
          {landing && <div className={css.landing} style={{ left: timeOf(scenes, landing) * scale }} />}
          <div className={css.playhead} style={{ left: time * scale }} />
          {caught !== undefined && <div className={css.caught} style={{ left: caught * scale }} />}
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

const isField = (target: EventTarget) => target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

interface WordsFieldProps {
  target: Target;
  left: number;
  width: number;
  onWords: (words: string) => void;
  onDone: () => void;
}

/** Writes over a sound: what is said in a line, or the name of anything else. */
function WordsField({ target: { kind, item }, left, width, onWords, onDone }: WordsFieldProps) {
  const common = {
    className: `${css.field} ${css[`field-${kind}`]}`,
    style: { left, width },
    autoComplete: 'off',
    autoFocus: true,
    onChange: ({ target: { value } }: { target: { value: string } }) => onWords(value),
    onKeyDown(event: KeyboardEvent) {
      // As in the script, Shift begins a new row.
      if (event.key === 'Escape' || (event.key === 'Enter' && !event.shiftKey)) {
        event.preventDefault();
        onDone();
      }
    },
    onBlur: onDone,
  };
  if (!('speaker' in item)) {
    // A name is given anew, and in a sentence something is corrected.
    return <input {...common} aria-label="Name" placeholder="Name" value={item.name} onFocus={(event) => event.target.select()} />;
  }
  return (
    <textarea
      {...common}
      aria-label="Subtitle"
      placeholder={hints.line}
      rows={1}
      value={item.text}
      onFocus={({ target: field }) => field.setSelectionRange(field.value.length, field.value.length)}
    />
  );
}

interface LabelsProps {
  /** The row of the chosen sound. */
  tall: SoundKind | undefined;
  onAddSound?: (kind: SoundKind) => void;
  /** Missing where nothing can be added. */
  onAddShot?: () => void;
  onAddChapter?: () => void;
}

function Labels({ tall, onAddShot, onAddChapter, onAddSound }: LabelsProps) {
  const track = (kind: SoundKind) => ({
    row: trackLook(kind, tall),
    onAdd: onAddSound && (() => onAddSound(kind)),
  });
  return (
    <div className={css.labels}>
      <Label row={css.ruler} add="Add chapter" onAdd={onAddChapter} />
      <Label row={css.shots} name="Shots" add="Add shot" onAdd={onAddShot} />
      <Label {...track('line')} name="Voices" add="Add line" expandable />
      <Label row={css.track} name="Subtitles" add="Add subtitle" />
      <Label {...track('music')} name="Music" add="Add music" />
      <Label {...track('ambience')} name="Ambience" add="Add ambience" />
      <Label {...track('effect')} name="Effects" add="Add effect" />
    </div>
  );
}

const trackLook = (kind: SoundKind, tall: SoundKind | undefined) => `${css.track} ${kind === tall ? css.tall : ''}`;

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
  /** The chosen sound. */
  soundKind: SoundKind | undefined;
  soundAt: number | undefined;
}

/** Everything that stays still while the playhead moves, so it is not redrawn on every frame. */
const Lanes = memo(function Lanes(props: LanesProps) {
  const { cinematic, scenes, overlaps, scale, editable, shot: chosen, chapter, stretched, lifted, dropOn, soundKind } = props;
  const { lines, music, ambience, effects, duration, pictures } = cinematic;
  const place = (span: Span) => ({ left: span.start * scale, width: span.duration * scale });
  const shots = scenes.flatMap((scene) => scene.shots);
  // Music and ambience stay in place when the pictures before its end get fewer. What lies past the end waits.
  const heard = <T extends Span & { at: number }>(clips: T[]) =>
    clips
      .filter(({ start }) => start < duration)
      .map((clip) => ({ ...clip, duration: Math.min(clip.duration, duration - clip.start) }));
  const marked = (kind: SoundKind, at: number) => ({
    marks: editable ? { [SOUND]: `${kind} ${at}` } : undefined,
    chosen: kind === soundKind && at === props.soundAt,
  });
  const track = (kind: 'music' | 'ambience' | 'effect', clips: (SoundClip & { at: number })[], wave: string) => (
    <div className={trackLook(kind, soundKind)} {...{ [TRACK]: kind }}>
      {heard(clips).map((clip) => (
        <Clip
          key={clip.at}
          look={css[kind]}
          span={clip}
          scale={scale}
          drawn={editable ? undefined : wave}
          sound={soundOf(cinematic, clip)}
          {...marked(kind, clip.at)}
        >
          {clip.name}
        </Clip>
      ))}
    </div>
  );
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
          <Tile
            key={shot.key}
            className={`${css.shot} ${shot.key === chosen ? css.current : ''} ${shot.key === lifted ? css.lifted : ''} ${shot.key === dropOn ? css.dropOn : ''}`}
            style={{ ...place(shot), width: shot.duration * scale + SHARED_BORDER }}
            title={`${shot.id} ${shot.title || 'Untitled'} · ${secondsOf(shot.duration)} s`}
            marks={editable ? { [SHOT]: shot.key } : undefined}
          >
            <ShotPicture palette={shot.palette} picture={pictureOf(pictures, shot)} className={css.thumbnail} />
            <span>{shot.id}</span>
            {shot.duration * scale > ROOM_FOR_TITLE && <span className={css.shotTitle}>{shot.title}</span>}
            {shot.key === stretched && <span className={css.length}>{secondsOf(shot.duration)} s</span>}
            {editable && <span className={css.edge} title="Drag to change the length" {...{ [EDGE]: '' }} />}
          </Tile>
        ))}
      </div>

      <div className={trackLook('line', soundKind)} {...{ [TRACK]: 'line' }}>
        {lines.map((line, index) => (
          <Clip
            key={index}
            look={`${css.voice} ${overlaps.has(index) ? css.overlapping : ''}`}
            span={line}
            scale={scale}
            drawn={editable ? undefined : speechWave}
            sound={soundOf(cinematic, line)}
            centred
            outdated={isOutdated(line)}
            {...marked('line', index)}
          >
            {line.speaker}
          </Clip>
        ))}
      </div>
      <div className={css.track} {...{ [TRACK]: 'line' }}>
        {lines.map((line, index) => {
          const { marks, chosen } = marked('line', index);
          return (
            <Tile
              key={index}
              className={`${css.clip} ${css.subtitle} ${chosen ? css.chosen : ''}`}
              style={place(line)}
              title={editable ? 'Double-click to edit' : undefined}
              marks={marks && { ...marks, [WORDS]: '' }}
            >
              <span className={css.clipName}>{line.text}</span>
            </Tile>
          );
        })}
      </div>
      {track('music', soundPieces(music), steadyWave)}
      {track('ambience', soundPieces(ambience), steadyWave)}
      {track('effect', effects.map((clip, at) => ({ ...clip, at })), hitWave)}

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

interface TileProps extends Pick<ComponentProps<'button'>, 'className' | 'style' | 'title' | 'children'> {
  /** What it says about itself. Missing in the sample, where it is only looked at. */
  marks: Record<string, string> | undefined;
}

/** A button where it can be chosen, and only a picture of it in the sample. */
function Tile({ marks, ...rest }: TileProps) {
  return marks ? <button type="button" {...rest} {...marks} /> : <div {...rest} />;
}

interface ClipProps {
  look: string | undefined;
  span: Line | SoundClip;
  scale: number;
  /** A pattern instead of a real sound, in the sample. */
  drawn: string | undefined;
  /** Missing while there is no file. */
  sound: Sound | undefined;
  centred?: boolean;
  outdated?: boolean;
  chosen: boolean;
  marks: Record<string, string> | undefined;
  children: string;
}

function Clip({ look, span, scale, drawn, sound, centred = false, outdated = false, chosen, marks, children }: ClipProps) {
  const width = span.duration * scale;
  const trims = marks !== undefined && sound !== undefined;
  const missing = !drawn && !sound;
  const about = [children || 'Without a name', missing ? 'no sound yet, right-click to upload' : sound?.name, outdated && 'out of date'];
  return (
    <Tile
      className={`${css.clip} ${look} ${missing ? css.missing : ''} ${chosen ? css.chosen : ''}`}
      style={{ left: span.start * scale, width }}
      title={marks && about.filter(Boolean).join(' · ')}
      marks={marks}
    >
      {sound && <Shape sound={sound} from={fromOf(span)} seconds={span.duration} width={width} centred={centred} />}
      <span className={css.clipName}>
        {outdated && <i className={css.outdated} />}
        {children}
      </span>
      {drawn && <span className={css.wave} style={{ maskImage: drawn }} />}
      {trims && <span className={`${css.edge} ${css.first}`} title="Drag to trim the start" {...{ [TRIM]: 'start' }} />}
      {trims && <span className={css.edge} title="Drag to trim the end" {...{ [TRIM]: 'end' }} />}
    </Tile>
  );
}

/** In pixels. */
const BAR_STEP = 4;
const BAR_WIDTH = 2;
/** More are not seen apart, and would make a long sound slow to draw. */
const MAX_BARS = 6000;

interface ShapeProps {
  sound: Sound;
  /** Where in it that begins which is heard, and how much that is. */
  from: number;
  seconds: number;
  width: number;
  centred: boolean;
}

/** The real shape of a sound, in time with the ruler. */
const Shape = memo(function Shape({ sound, from, seconds, width, centred }: ShapeProps) {
  const { duration, peaks } = useShape(sound);
  const path = useMemo(() => {
    const bars = Math.max(1, Math.min(MAX_BARS, Math.floor(width / BAR_STEP)));
    const step = width / bars;
    return barsOf({ duration, peaks }, seconds, bars, from)
      .map((level, bar) => {
        // Of a hundred. What is very quiet is still seen, and what is silent is not.
        const height = level > 0 ? Math.max(2, Math.round(level * 88)) : 0;
        const top = centred ? 50 - height / 2 : 100 - height;
        return height > 0 ? `M${(bar * step).toFixed(1)} ${top}h${BAR_WIDTH}v${height}h-${BAR_WIDTH}z` : '';
      })
      .join('');
  }, [duration, peaks, from, seconds, width, centred]);
  return (
    <svg className={css.shape} viewBox={`0 0 ${width} 100`} preserveAspectRatio="none" aria-hidden>
      <path d={path} />
    </svg>
  );
});
