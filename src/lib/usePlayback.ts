import { useCallback, useEffect, useState } from 'react';

import { clamp } from './time';

export interface Playback {
  time: number;
  playing: boolean;
  toggle: () => void;
  seek: (time: number) => void;
}

/** The clock of the editor. It only counts time; there is no sound to follow yet. */
export function usePlayback(duration: number): Playback {
  const [time, setTime] = useState(0);
  const [running, setRunning] = useState(false);
  const ended = time >= duration;
  const playing = running && !ended;

  useEffect(() => {
    if (!playing) return;
    let previous = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const passed = Math.max(0, now - previous) / 1000;
      previous = now;
      setTime((current) => Math.min(current + passed, duration));
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, duration]);

  const toggle = useCallback(() => {
    if (ended) setTime(0);
    setRunning(!playing);
  }, [ended, playing]);

  const seek = useCallback(
    (target: number) => {
      // At the end the clock has stopped; moving back should not start it again by itself.
      if (ended) setRunning(false);
      setTime(clamp(target, 0, duration));
    },
    [ended, duration],
  );

  return { time, playing, toggle, seek };
}
