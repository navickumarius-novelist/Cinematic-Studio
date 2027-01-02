import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Mixer } from '../sounds/mixer';
import type { Cue } from '../sounds/sounds';
import * as clocks from './clock';

export interface Playback extends clocks.Clock {
  toggle: () => void;
  pause: () => void;
  /** `length` is for a cinematic that gets another length at the same moment. */
  seek: (time: number, length?: number) => void;
  /** While the playhead is held, all waits with it, and goes on from where it is let go. */
  hold: () => void;
  release: () => void;
  /** Plays only from one moment to another, and then goes back to where it began. */
  playPart: (from: number, until: number) => void;
  /** The files of sounds that could not be opened, until `heardOf`. */
  silent: readonly string[];
  heardOf: () => void;
}

/** How long the playhead has to rest before the sounds there are opened, in milliseconds. */
const RESTS = 300;

const NO_CUES: readonly Cue[] = [];

/** The clock of the editor. It follows the sound, and counts by itself where there is none. */
export function usePlayback(duration: number, cues = NO_CUES): Playback {
  const [clock, setClock] = useState<clocks.Clock>({ time: 0, playing: false });
  /** The newest clock, as several things can happen before the next redraw. */
  const now = useRef(clock);
  const held = useRef(false);
  const part = useRef<{ from: number; until: number }>(undefined);
  const [silent, setSilent] = useState<readonly string[]>([]);
  const [cut, setCut] = useState(0);
  const [mixer] = useState(
    () =>
      new Mixer({
        onFailed: (file) => setSilent((files) => (files.includes(file) ? files : [...files, file])),
        onCut: () => setCut((times) => times + 1),
      }),
  );
  const { time, playing } = clock;

  const set = useCallback((next: clocks.Clock) => {
    now.current = next;
    setClock(next);
  }, []);
  /** Moves the clock because somebody did, and the sound with it. */
  const move = useCallback(
    (next: clocks.Clock) => {
      part.current = undefined;
      set(next);
      if (next.playing && !held.current) mixer.start(next.time);
      else mixer.stop();
    },
    [mixer, set],
  );

  useEffect(() => {
    mixer.set(cues);
    // The first sound arrived while all was silent, so there is nothing yet that plays.
    if (now.current.playing && !held.current && mixer.position() === undefined) mixer.start(now.current.time);
  }, [mixer, cues]);
  useEffect(() => {
    if (playing) return;
    const timer = setTimeout(() => mixer.prepare(time), RESTS);
    return () => clearTimeout(timer);
  }, [mixer, cues, playing, time]);
  useEffect(() => {
    if (cut > 0 && now.current.playing) move({ ...now.current, playing: false });
  }, [cut, move]);
  useEffect(() => () => mixer.stop(), [mixer]);

  useEffect(() => {
    if (!playing) return;
    let previous = performance.now();
    let frame = requestAnimationFrame(function step(moment) {
      const passed = Math.max(0, moment - previous) / 1000;
      previous = moment;
      frame = requestAnimationFrame(step);
      if (held.current || !now.current.playing) return;
      const heard = mixer.position();
      const next = clocks.tick(now.current, heard === undefined ? passed : heard - now.current.time, duration);
      const only = part.current;
      if (only && next.time >= only.until) return move({ time: only.from, playing: false });
      set(next);
      if (!next.playing) mixer.stop();
    });
    return () => cancelAnimationFrame(frame);
  }, [mixer, move, set, playing, duration]);

  const actions = useMemo(
    () => ({
      toggle: () => move(clocks.toggle(now.current, duration)),
      seek: (target: number, length = duration) => move(clocks.seek(now.current, target, length)),
      pause() {
        if (now.current.playing) move({ ...now.current, playing: false });
      },
      hold() {
        held.current = true;
        mixer.stop();
      },
      release() {
        if (!held.current) return;
        held.current = false;
        if (now.current.playing) mixer.start(now.current.time);
      },
      playPart(from: number, until: number) {
        move({ time: from, playing: from < duration });
        part.current = { from, until: Math.min(until, duration) };
      },
      heardOf: () => setSilent([]),
    }),
    [mixer, move, duration],
  );

  // It may have become shorter than where the clock stands.
  return { ...clock, time: Math.min(time, duration), ...actions, silent };
}
