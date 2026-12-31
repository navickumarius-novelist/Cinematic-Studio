import type { Cinematic } from '../data/cinematic';
import { formatClock } from '../lib/time';

export function shotCount({ shots }: Cinematic): string {
  if (shots.length === 0) return 'No shots yet';
  return shots.length === 1 ? '1 shot' : `${shots.length} shots`;
}

/** "01:40 · 18 shots" */
export const lengthAndShots = (data: Cinematic): string =>
  data.shots.length > 0 ? `${formatClock(data.duration)} · ${shotCount(data)}` : shotCount(data);
