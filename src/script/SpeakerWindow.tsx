import { type FormEvent, useState } from 'react';

import { MAX_SPEAKER } from '../data/check';
import type { Line } from '../data/cinematic';
import { Button } from '../parts/Button';
import { Icon } from '../parts/Icon';
import { Window } from '../parts/Window';
import { NARRATOR } from './edit';
import css from './WindowList.module.css';

interface SpeakerWindowProps {
  lines: readonly Line[];
  /** Missing for a line that is about to be added. */
  speaker?: string;
  onPick: (speaker: string) => void;
  onClose: () => void;
}

/** Asks who says a line. A new character only gets a name here, until there is a place for more (#17). */
export function SpeakerWindow({ lines, speaker, onPick, onClose }: SpeakerWindowProps) {
  const [name, setName] = useState<string>();
  const speakers = [...new Set([NARRATOR, ...lines.map((line) => line.speaker)])];

  if (name !== undefined) {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      if (name.trim()) onPick(name.trim());
    };
    return (
      <Window title="New character" typed onClose={onClose}>
        <form className={css.form} onSubmit={submit}>
          <input
            aria-label="Name"
            placeholder="Name"
            value={name}
            maxLength={MAX_SPEAKER}
            autoComplete="off"
            autoFocus
            onChange={({ target }) => setName(target.value)}
          />
          <Button type="submit" main disabled={!name.trim()}>
            Add
          </Button>
        </form>
      </Window>
    );
  }
  return (
    <Window title="Who says it?" onClose={onClose}>
      <div className={css.list}>
        {speakers.map((one) => {
          const count = lines.filter((line) => line.speaker === one).length;
          return (
            <button
              key={one}
              type="button"
              aria-current={one === speaker || undefined}
              onClick={() => onPick(one)}
            >
              <span className={css.name}>{one}</span>
              {one === speaker && <Icon name="check" size={16} />}
              <span className={css.count}>{count === 1 ? '1 line' : `${count} lines`}</span>
            </button>
          );
        })}
        <button type="button" onClick={() => setName('')}>
          <Icon name="plus" size={16} />
          <span className={css.name}>New character</span>
        </button>
      </div>
    </Window>
  );
}
