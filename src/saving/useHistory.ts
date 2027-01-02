import { useMemo, useState } from 'react';

import { complete } from '../data/belonging';
import type { Cinematic } from '../data/cinematic';
import { type Step, keeping } from './steps';
import { type Item, sameContent } from './studio';
import { studio } from './useStudio';

/** How many changes can be undone. */
const UNDO = 50;

interface State<Mark> {
  /** The cinematic as last seen or changed here. */
  seen: Cinematic;
  past: Step<Mark>[];
  /** What is being written. All of it is undone at once. */
  writing?: string;
}

/**
 * Saves every change to one cinematic and takes changes back. A `mark` is kept with each change: it
 * says where somebody was when making it, and comes back with Undo.
 */
export function useHistory<Mark>({ id, data }: Item) {
  const [state, setState] = useState<State<Mark>>({ seen: data, past: [] });

  // Changed on another device. Undo would take that change back as well, so it starts over.
  const same = useMemo(() => sameContent(data, state.seen), [data, state.seen]);
  if (!same) setState({ seen: data, past: [] });

  const { past, writing } = state;
  return {
    canUndo: past.length > 0,
    /**
     * Makes a change. Refused when something else was changed first.
     * Changes with the same `written` after each other are one step of Undo.
     * `keep` adds what Undo must not lose to an earlier state, such as a picture that was uploaded.
     */
    change(
      cinematic: Cinematic,
      mark: Mark,
      written?: string,
      keep?: (before: Cinematic) => Cinematic,
    ): 'made' | 'same' | 'refused' {
      // An older cinematic is not changed by only learning which shot everything belongs to.
      if (sameContent(cinematic, data) || sameContent(cinematic, complete(data))) return 'same';
      if (!studio.change(id, data, cinematic, written !== undefined)) return 'refused';
      if (keep) {
        const kept = keeping([...past, { cinematic: data, mark }], cinematic, keep);
        // With no step of its own, what is being written goes on.
        setState({ seen: cinematic, past: kept.slice(-UNDO), writing: kept.length > past.length ? undefined : writing });
        return 'made';
      }
      const goesOn = written !== undefined && written === writing;
      const first = goesOn ? past.at(-1)?.cinematic : undefined;
      if (first && (sameContent(cinematic, first) || sameContent(cinematic, complete(first)))) {
        // Everything written was taken back again, so there is nothing left to undo.
        setState({ seen: cinematic, past: past.slice(0, -1) });
        return 'made';
      }
      setState({
        seen: cinematic,
        past: goesOn ? past : [...past, { cinematic: data, mark }].slice(-UNDO),
        writing: written,
      });
      return 'made';
    },
    /** What is written from now on is a step of its own. */
    stopWriting: () => setState((now) => (now.writing === undefined ? now : { ...now, writing: undefined })),
    /** Takes the last change back, and gives it as it was before. */
    undo() {
      const before = past.at(-1);
      if (!before || !studio.change(id, data, before.cinematic)) return undefined;
      setState({ seen: before.cinematic, past: past.slice(0, -1) });
      return before;
    },
  };
}
