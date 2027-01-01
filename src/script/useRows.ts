import { type MouseEvent, useMemo, useState } from 'react';

import type { Cinematic } from '../data/cinematic';
import { sameContent } from '../saving/studio';
import type { Cursor, Tool } from './OpenRow';
import { type Addable, type Edited, add, moveTo, remove, setContinues, setSpeaker, setText } from './edit';
import { tappedLetter } from './Rows';
import { type Entry, goesOn, isLong, listEntries, toScript } from './script';
import type { Editing } from './useEditing';

/** What is being asked, and about which place in `listEntries`. */
export type Question =
  /** `beside` is the button that was pressed, where the answer stands next to it. */
  | { about: 'kind'; below: number; beside?: DOMRect }
  | { about: 'speaker'; below: number }
  | { about: 'speaker' | 'sound'; at: number }
  | { about: 'removing'; at: number };

interface Options {
  /** A cue was added, so the cues have to be seen. */
  onCue: () => void;
  /** Somebody went to a row. */
  onGo?: (cinematic: Cinematic, at: number) => void;
}

export type Rows = ReturnType<typeof useRows>;

/** What can be done with the rows of a script, the same on the phone and on the computer. */
export function useRows(cinematic: Cinematic, editing: Editing, { onCue, onGo }: Options) {
  const { open, setOpen } = editing;
  const entries: Entry[] = useMemo(() => listEntries(toScript(cinematic)), [cinematic]);
  /** Whether the words of the chosen row are being written, or it is only chosen. */
  const [typing, setTyping] = useState(false);
  const [cursor, setCursor] = useState<Cursor>({});
  const [asked, setAsked] = useState<{ question: Question; seen: Cinematic }>();
  // A question names a row by its place. After a change from another device that can be another row.
  const question = asked && sameContent(asked.seen, cinematic) ? asked.question : undefined;

  const opened = open === undefined ? undefined : entries[open];
  const writing = typing && opened !== undefined && !goesOn(opened);

  const ask = (next: Question) => setAsked({ question: next, seen: cinematic });
  const answered = () => setAsked(undefined);
  /** Makes a change and goes to the row it is about. */
  const apply = (edited: Edited | undefined) => {
    if (edited && editing.apply(edited) && edited.at !== undefined) onGo?.(edited.cinematic, edited.at);
  };
  /** Goes on writing in a row that is new. */
  const start = (edited: Edited | undefined) => {
    if (!edited) return;
    apply(edited);
    setCursor({});
    setTyping(true);
  };

  const choose = (at: number | undefined) => {
    setTyping(false);
    setOpen(at);
    if (at !== undefined) onGo?.(cinematic, at);
  };
  const write = (at: number, letter?: number) => {
    setCursor({ at: letter });
    setTyping(true);
    if (at === open) return;
    setOpen(at);
    onGo?.(cinematic, at);
  };
  const canRemove = (at: number) => remove(cinematic, at) !== undefined;

  return {
    entries,
    open,
    opened,
    writing,
    cursor,
    question,
    ask,
    answered,
    /** Who says a line, or what the music or ambience does. */
    askLabel(at: number) {
      const entry = entries[at];
      ask({ about: entry && isLong(entry) ? 'sound' : 'speaker', at });
    },
    start,
    choose,
    write,
    /** The first tap on a row chooses it, the next one goes into its words. */
    tap(at: number, event: MouseEvent) {
      if (at !== open) choose(at);
      else if (goesOn(entries[at])) ask({ about: 'sound', at });
      // Among words being written a tap only moves the cursor, and the browser does that.
      else if (!writing) write(at, tappedLetter(event));
    },
    /** What can be done with the chosen row. With `beside` the list of what to add stands at its button. */
    toolsOf: (at: number, beside = false): Tool[] => [
      ...(goesOn(entries[at])
        ? []
        : [
            writing
              ? { icon: 'check' as const, name: 'Done writing', onClick: () => choose(at) }
              : { icon: 'edit' as const, name: 'Write', onClick: () => write(at) },
          ]),
      {
        icon: 'plus',
        name: 'Add below',
        onClick: ({ currentTarget }) =>
          ask({ about: 'kind', below: at, beside: beside ? currentTarget.getBoundingClientRect() : undefined }),
      },
      ...(canRemove(at)
        ? [{ icon: 'remove' as const, name: 'Remove', onClick: () => ask({ about: 'removing', at }) }]
        : []),
    ],
    setWords: (at: number, text: string) => editing.apply(setText(cinematic, at, text), true),
    move(at: number, onto: number) {
      setTyping(false);
      const moved = moveTo(cinematic, at, onto);
      if (moved) apply(moved);
      else setOpen(at);
    },
    addBelow(below: number, kind: Addable) {
      answered();
      if (kind === 'line') return ask({ about: 'speaker', below });
      if (kind !== 'chapter') onCue();
      start(add(cinematic, below, kind));
    },
    addLine(below: number, speaker: string) {
      answered();
      const line = add(cinematic, below, 'line');
      if (line?.at !== undefined) start(setSpeaker(line.cinematic, line.at, speaker));
    },
    recast(at: number, speaker: string) {
      answered();
      setTyping(writing);
      if (writing) setCursor({});
      apply(setSpeaker(cinematic, at, speaker));
    },
    changeSound(at: number, continues: boolean) {
      answered();
      if (writing) setCursor({});
      if (continues === goesOn(entries[at])) return;
      const edited = setContinues(cinematic, at, continues);
      if (!continues) return start(edited);
      setTyping(false);
      apply(edited);
    },
    remove(at: number) {
      answered();
      setTyping(false);
      apply(remove(cinematic, at));
    },
  };
}
