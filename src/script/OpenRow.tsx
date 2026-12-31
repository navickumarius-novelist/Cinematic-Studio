import { useLayoutEffect, useRef, useState } from 'react';

import css from './PhoneScript.module.css';
import { NARRATOR } from './edit';

/** Where the cursor goes when a row opens: a place in its words. Missing means the end. */
export type Cursor = { at?: number };

interface WordsFieldProps {
  value: string;
  hint: string;
  cursor: Cursor;
  /** A title is one line. */
  single?: boolean;
  onChange: (value: string) => void;
}

/** The words of the open row, written where they stand. */
export function WordsField({ value, hint, cursor, single = false, onChange }: WordsFieldProps) {
  const field = useRef<HTMLTextAreaElement>(null);

  // A new `cursor` stands for a new row, or for one that moved: then the keyboard has to stay open.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    const at = cursor.at ?? element.value.length;
    element.focus({ preventScroll: true });
    element.setSelectionRange(at, at);
  }, [cursor]);

  return (
    <textarea
      ref={field}
      className={css.field}
      rows={1}
      aria-label={hint}
      placeholder={hint}
      value={value}
      onChange={({ target }) =>
        onChange(single ? target.value.replace(/\s*\n\s*/g, ' ') : target.value)
      }
    />
  );
}

const NEW = 'new character';
const MAX_SPEAKER = 60;

interface SpeakerFieldProps {
  speaker: string;
  speakers: string[];
  onChange: (speaker: string) => void;
  /** Takes a new name letter by letter, so it is kept whatever is tapped next. */
  onName: (speaker: string) => void;
  onNamed: () => void;
}

/** The name above the open line. Tapping it offers the others, and a new one. */
export function SpeakerField({ speaker, speakers, onChange, onName, onNamed }: SpeakerFieldProps) {
  /** Who said the line before a new character is named. */
  const [before, setBefore] = useState<string>();
  const look = `${css.speaker} ${speaker === NARRATOR ? css.narrator : ''}`;

  if (before !== undefined) {
    return (
      <input
        className={css.newSpeaker}
        aria-label="Name of the new character"
        placeholder="Name"
        maxLength={MAX_SPEAKER}
        autoFocus
        onChange={({ target }) => onName(target.value.trim() || before)}
        onBlur={() => setBefore(undefined)}
        onKeyDown={({ key }) => {
          if (key !== 'Enter') return;
          setBefore(undefined);
          onNamed();
        }}
      />
    );
  }
  return (
    <select
      className={look}
      aria-label="Character"
      value={speaker}
      onChange={({ target }) => (target.value === NEW ? setBefore(speaker) : onChange(target.value))}
    >
      {speakers.map((name) => (
        <option key={name}>{name}</option>
      ))}
      <option value={NEW}>New character…</option>
    </select>
  );
}
