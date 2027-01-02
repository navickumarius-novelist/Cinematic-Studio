import { useMemo, useState } from 'react';

import type { Cinematic } from '../data/cinematic';
import { sameContent } from '../saving/studio';
import type { useHistory } from '../saving/useHistory';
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
  // Neither the time, nor the names of shots, nor another picture or recording say that it is another row.
  const aside = { start: 0, duration: 0, key: undefined, shot: undefined, offset: undefined, picture: undefined, voice: undefined, sound: undefined };
  return entry && JSON.stringify([entry.kind, { ...entry.item, ...aside }]);
};

export type Editing = ReturnType<typeof useEditing>;

/**
 * Editing the script of one cinematic: which row is chosen, and changes to it. `mark` goes with
 * each change into the history, which the rest of the editor can share.
 */
export function useEditing<Mark>(
  data: Cinematic,
  history: Pick<ReturnType<typeof useHistory<Mark>>, 'change' | 'stopWriting'>,
  mark: Mark,
) {
  const [{ seen, open }, setState] = useState<State>({ seen: data });

  // Changed on another device, another row may stand at that place.
  const unchanged = useMemo(() => data === seen || sameContent(data, seen), [data, seen]);
  if (!unchanged) {
    const same = open !== undefined && rowAt(data, open) === rowAt(seen, open);
    setState({ seen: data, open: same ? open : undefined });
  }

  return {
    open,
    setOpen(at: number | undefined) {
      history.stopWriting();
      setState({ seen, open: at });
    },
    /** Makes a change made with the rules in `edit.ts`. Undefined, a refusal, changes nothing. Says whether it was made. */
    apply(edited: Edited | undefined, written = false): boolean {
      if (!edited) return false;
      const { cinematic, at } = edited;
      const result = history.change(cinematic, mark, written ? String(at) : undefined);
      if (result === 'refused') return false;
      setState({ seen: result === 'made' ? cinematic : data, open: at });
      return true;
    },
  };
}
