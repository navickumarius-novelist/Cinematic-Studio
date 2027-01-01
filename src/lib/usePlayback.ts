import { useCallback, useEffect, useState } from 'react';

import * as clocks from './clock';

export interface Playback extends clocks.Clock {
  toggle: () => void;
  pause: () => void;
  /** `length` is for a cinematic that gets another length at the same moment. */
  seek: (time: number, length?: number) => void;
}

/** The clock of the editor. It only counts time; there is no sound to follow yet. */
export function usePlayback(duration: number): Playback {
  const [clock, setClock] = useState<clocks.Clock>({ time: 0, playing: false });
  const { playing } = clock;

  useEffect(() => {
    if (!playing) return;
    let previous = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const passed = Math.max(0, now - previous) / 1000;
      previous = now;
      setClock((current) => clocks.tick(current, passed, duration));
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, duration]);

  const toggle = useCallback(() => setClock((now) => clocks.toggle(now, duration)), [duration]);
  const seek = useCallback(
    (target: number, length = duration) => setClock((now) => clocks.seek(now, target, length)),
    [duration],
  );

  const pause = useCallback(() => setClock((now) => (now.playing ? { ...now, playing: false } : now)), []);

  // It may have become shorter than where the clock stands.
  return { ...clock, time: Math.min(clock.time, duration), toggle, pause, seek };
}
