import { SLACK, round } from '../data/belonging';
import { type Cinematic, soundPieces } from '../data/cinematic';
import type { Drag, Edge } from './arrange';
import { type Target, clipsOf, lengthOf } from './sounds';

/** What a sound can catch on while it is dragged. */
export interface Snapping {
  /** How long it is, so that its end can catch too. */
  length: number;
  /** The playhead, and where all other sounds, in every row, and all shots begin and end. */
  places: readonly number[];
}

/**
 * Taken once, when the drag begins. The last voice makes the cinematic shorter while it is dragged,
 * which takes the playhead along, and the sound would catch on itself.
 */
export function snappingOf(cinematic: Cinematic, target: Target, playhead: number): Snapping {
  const own = target.item.start;
  const others = (['line', 'music', 'ambience', 'effect'] as const).flatMap((kind) => {
    const clips = kind === 'music' || kind === 'ambience' ? soundPieces(cinematic[kind]) : clipsOf(cinematic, kind);
    // Of two in one row that start together, the one in hand is known by its place.
    return clips.filter((clip, at) => kind !== target.kind || ('at' in clip ? clip.start !== own : at !== target.at));
  });
  const ends = [...others, ...cinematic.shots].flatMap(({ start, duration }) => [start, start + duration]);
  // The playhead was put there on purpose, so it comes first of two that are as near.
  const places = new Set([playhead, ...ends].map(round));
  return {
    length: lengthOf(cinematic, target),
    // What plays on past the end of the cinematic is not seen to end.
    places: [...places].filter((place) => place <= cinematic.duration + SLACK),
  };
}

/**
 * Lets what is dragged catch on the playhead, another sound or the edge of a shot when it comes
 * closer than `near`, in seconds. Dragged further, it lets go again.
 */
export function snap(edge: Edge | undefined, time: number, { length, places }: Snapping, near: number): Drag {
  let found: Drag = { edge, time };
  let closest = near;
  for (const at of places) {
    // A whole sound catches with its start or its end, and an edge only with itself.
    for (const wanted of edge ? [at] : [at, round(at - length)]) {
      const far = Math.abs(wanted - time);
      if (wanted < 0 || far >= closest) continue;
      closest = far;
      found = { edge, time: wanted, at };
    }
  }
  return found;
}
