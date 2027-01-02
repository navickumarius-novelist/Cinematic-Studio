import type { Cinematic } from '../data/cinematic';
import { sameContent } from './studio';

/** What Undo goes back to. */
export interface Step<Mark> {
  cinematic: Cinematic;
  mark: Mark;
}

/**
 * The steps of Undo with something added to all of them, so that none takes it away again. When
 * that is all that the last one changed, there is nothing to undo about it.
 */
export function keeping<Mark>(
  past: Step<Mark>[],
  changed: Cinematic,
  keep: (before: Cinematic) => Cinematic,
): Step<Mark>[] {
  const kept = past.map((step) => ({ ...step, cinematic: keep(step.cinematic) }));
  return sameContent(kept.at(-1)!.cinematic, changed) ? kept.slice(0, -1) : kept;
}
