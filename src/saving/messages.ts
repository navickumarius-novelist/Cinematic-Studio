import type { Cinematic } from '../data/cinematic';

/** What the studio and the saving service say to each other. */

/** Which version of a cinematic is stored. Grows by one with every save. */
export interface Version {
  id: string;
  rev: number;
}

export interface Stored extends Version {
  data: Cinematic;
  /** Milliseconds since 1970. */
  changedAt: number;
  /** Names the save that made this version, so a studio can recognise its own. */
  saveId: string;
}

export interface SaveRequest {
  /** The version the change was made to. 0 for a new cinematic. */
  baseRev: number;
  saveId: string;
  data: Cinematic;
  /** Keep the version being replaced, however recently another one was kept. */
  keepReplaced?: boolean;
}

export interface KeepRequest {
  /** Names the kept state, so sending it twice keeps it once. */
  stateId: string;
  data: Cinematic;
}
