import { useState } from 'react';

import type { Cinematic } from '../data/cinematic';
import { type Item, sameContent } from '../saving/studio';
import { studio } from '../saving/useStudio';
import type { Edited } from './edit';
import { listEntries, toScript } from './script';

/** How many changes can be undone. */
const UNDO = 50;

interface State {
  /** The cinematic as last seen or changed here. */
  seen: Cinematic;
  past: Cinematic[];
  /** The chosen row: its place in `listEntries`. */
  open?: number;
  /** The row whose words are being written. All of it is undone at once. */
  writing?: number;
}

const rowAt = (cinematic: Cinematic, at: number) => {
  const entry = listEntries(toScript(cinematic))[at];
  return entry && JSON.stringify([entry.kind, { ...entry.item, start: 0, duration: 0 }]);
};

/** Editing one cinematic: which row is chosen, saving every change, and taking changes back. */
export function useEditing({ id, data }: Item) {
  const [state, setState] = useState<State>({ seen: data, past: [] });

  // Changed on another device. Undo would take that change back as well, so it starts over.
  if (data !== state.seen && !sameContent(data, state.seen)) {
    const { open, seen } = state;
    const same = open !== undefined && rowAt(data, open) === rowAt(seen, open);
    setState({ seen: data, past: [], open: same ? open : undefined });
  }

  const { past, open, writing } = state;
  return {
    open,
    canUndo: past.length > 0,
    setOpen: (at: number | undefined) => setState({ ...state, open: at, writing: undefined }),
    /** Makes a change made with the rules in `edit.ts`. Undefined, a refusal, changes nothing. */
    apply(edited: Edited | undefined, written = false) {
      if (!edited) return;
      if (sameContent(edited.cinematic, data)) {
        setState({ ...state, open: edited.at });
        return;
      }
      if (!studio.change(id, data, edited.cinematic, written)) return;
      const goesOn = written && writing === edited.at;
      setState({
        seen: edited.cinematic,
        past: goesOn ? past : [...past, data].slice(-UNDO),
        open: edited.at,
        writing: written ? edited.at : undefined,
      });
    },
    undo() {
      const before = past.at(-1);
      if (!before || !studio.change(id, data, before)) return;
      setState({ seen: before, past: past.slice(0, -1) });
    },
  };
}
