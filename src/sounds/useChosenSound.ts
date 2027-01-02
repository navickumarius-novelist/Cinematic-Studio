import { useState } from 'react';

import type { Cinematic } from '../data/cinematic';
import { type Target, follow } from './sounds';

interface State {
  /** The cinematic in which `target` names a sound. */
  seen: Cinematic;
  target?: Target;
  /** Its words are being written on the timeline: of a line what is said, of anything else its name. */
  writing?: boolean;
  /** Who says the line is being asked. */
  asking?: boolean;
  menu?: SoundMenuAt;
}

/** Where the menu of the chosen sound opened. */
export interface SoundMenuAt {
  x: number;
  y: number;
  /** The moment that was clicked. */
  time: number;
}

/** Which sound on the timeline is chosen, and what is done with it. It stays the same one when the cinematic changes. */
export function useChosenSound(data: Cinematic) {
  const [state, setState] = useState<State>({ seen: data });
  let now = state;
  if (state.seen !== data) {
    const target = state.target && follow(state.target, data);
    now = target ? { ...state, seen: data, target } : { seen: data };
    setState(now);
  }
  return {
    target: now.target,
    writing: now.writing ?? false,
    asking: now.asking ?? false,
    menu: now.menu,
    /** `seen` is for one that was just added, and is not in `data` yet. */
    choose: (target: Target | undefined, more: { writing?: boolean; menu?: SoundMenuAt } = {}, seen = data) =>
      setState(target ? { seen, target, ...more } : { seen }),
    write: (writing: boolean) => setState((last) => ({ ...last, writing, menu: undefined })),
    ask: (asking: boolean) => setState((last) => ({ ...last, asking, menu: undefined })),
    closeMenu: () => setState((last) => ({ ...last, menu: undefined })),
  };
}
