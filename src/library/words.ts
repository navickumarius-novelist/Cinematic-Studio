import type { Cinematic } from '../data/cinematic';

export function shotCount({ shots }: Cinematic): string {
  if (shots.length === 0) return 'No shots yet';
  return shots.length === 1 ? '1 shot' : `${shots.length} shots`;
}
