import { useState } from 'react';

import type { Cinematic } from '../data/cinematic';
import { type Item, sameContent } from '../saving/studio';
import { useHistory } from '../saving/useHistory';
import type { Edited } from './edit';
import { listEntries, toScript } from './script';

interface State {
  /** The cinematic in which `open` names a row. */
  seen: Cinematic;
  /** The chosen row: its place in `listEntries`. */
  open?: number;
}

const rowAt = (cinematic: Cinematic, at: number) => {
  const entry = listEntries(toScript(cinematic))[at];
  // Neither the time nor the names of shots say that it is another row.
  const aside = { start: 0, duration: 0, key: undefined, shot: undefined, offset: undefined };
  return entry && JSON.stringify([entry.kind, { ...entry.item, ...aside }]);
};

/** Editing the script of one cinematic: which row is chosen, and changes to it. */
export function useEditing(item: Item) {
  const { data } = item;
  const history = useHistory<undefined>(item);
  const [{ seen, open }, setState] = useState<State>({ seen: data });

  // Changed on another device, another row may stand at that place.
  if (data !== seen && !sameContent(data, seen)) {
    const same = open !== undefined && rowAt(data, open) === rowAt(seen, open);
    setState({ seen: data, open: same ? open : undefined });
  }

  return {
    open,
    canUndo: history.canUndo,
    setOpen(at: number | undefined) {
      history.stopWriting();
      setState({ seen, open: at });
    },
    /** Makes a change made with the rules in `edit.ts`. Undefined, a refusal, changes nothing. */
    apply(edited: Edited | undefined, written = false) {
      if (!edited) return;
      const { cinematic, at } = edited;
      const result = history.change(cinematic, undefined, written ? String(at) : undefined);
      if (result !== 'refused') setState({ seen: result === 'made' ? cinematic : data, open: at });
    },
    undo() {
      const before = history.undo();
      if (before) setState({ seen: before.cinematic });
    },
  };
}
