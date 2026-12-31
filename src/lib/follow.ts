/** A bigger step than this, in seconds, is somebody moving the playhead and not the clock running. */
const JUMP = 0.5;

interface Move {
  /** Where the playhead was and is, in seconds. */
  from: number;
  to: number;
  playing: boolean;
  scale: number;
  scrollLeft: number;
  width: number;
}

/**
 * Where the timeline has to scroll so that the playhead stays in sight, or undefined to stay put.
 * If the user has scrolled away during playback, the view is left where they put it.
 */
export function followPlayhead(move: Move): number | undefined {
  const { from, to, playing, scale, scrollLeft, width } = move;
  // One pixel of slack, so rounding does not count a playhead at the very edge as out of sight.
  const shown = (time: number) =>
    time * scale >= scrollLeft - 1 && time * scale <= scrollLeft + width + 1;

  if (shown(to)) return undefined;
  const moved = !playing || Math.abs(to - from) > JUMP;
  return moved || shown(from) ? Math.max(0, to * scale - width * 0.2) : undefined;
}
