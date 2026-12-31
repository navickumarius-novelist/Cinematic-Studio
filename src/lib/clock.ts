import { clamp } from './time';

export interface Clock {
  time: number;
  playing: boolean;
}

export function tick(clock: Clock, passed: number, duration: number): Clock {
  const time = Math.min(clock.time + passed, duration);
  return { time, playing: clock.playing && time < duration };
}

/** Play or pause. At the end, Play starts again from the beginning. */
export function toggle(clock: Clock, duration: number): Clock {
  if (clock.playing) return { ...clock, playing: false };
  return { time: clock.time >= duration ? 0 : clock.time, playing: duration > 0 };
}

/** Move to a time. Reaching the end stops the clock, and moving back does not start it again. */
export function seek(clock: Clock, target: number, duration: number): Clock {
  const time = clamp(target, 0, duration);
  return { time, playing: clock.playing && time < duration };
}
