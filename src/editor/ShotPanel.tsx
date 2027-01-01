import { type KeyboardEvent, useId, useState } from 'react';

import type { KeyedShot } from '../data/belonging';
import { MAX_NAME } from '../data/check';
import { secondsOf } from '../lib/time';
import { Button } from '../parts/Button';
import { Icon } from '../parts/Icon';
import { Panel } from './Panel';
import css from './Panel.module.css';
import { LENGTH_STEP, SHORTEST_SHOT, type Scene, type belongings } from './shots';
import { nameOfChapter } from './words';

interface ShotPanelProps {
  shot: KeyedShot;
  /** The place of its chapter. */
  chapter: number;
  scenes: readonly Scene[];
  belongings: ReturnType<typeof belongings>;
  /** Just added: it gets the cursor. */
  isNew: boolean;
  onBusy: () => void;
  onWords: (words: { title: string } | { note: string }) => void;
  onWritten: () => void;
  onLength: (seconds: number) => void;
  onChapter: (chapter: number) => void;
  onAdd: () => void;
  onSplit: () => void;
  /** Missing for the only shot. */
  onRemove?: () => void;
  onClose: () => void;
}

export function ShotPanel(props: ShotPanelProps) {
  const { shot, chapter, scenes, belongings, isNew, onWords, onWritten } = props;
  const id = useId();
  const isFirst = scenes[chapter]?.shots[0]?.key === shot.key;

  return (
    <Panel title={`Shot ${shot.id}`} onBusy={props.onBusy} onClose={props.onClose}>
      <label className={css.label} htmlFor={`${id}-title`}>
        Title
      </label>
      <input
        id={`${id}-title`}
        className={css.field}
        placeholder="What to call this shot"
        value={shot.title ?? ''}
        maxLength={MAX_NAME}
        autoComplete="off"
        autoFocus={isNew}
        onChange={({ target }) => onWords({ title: target.value })}
        onBlur={onWritten}
      />
      <label className={css.label} htmlFor={`${id}-note`}>
        Note
      </label>
      <textarea
        id={`${id}-note`}
        className={css.field}
        placeholder="What happens in it"
        rows={3}
        value={shot.note ?? ''}
        onChange={({ target }) => onWords({ note: target.value })}
        onBlur={onWritten}
      />
      <div className={css.pair}>
        <div>
          <label className={css.label} htmlFor={`${id}-length`}>
            Length
          </label>
          <Length id={`${id}-length`} seconds={shot.duration} onChange={props.onLength} />
        </div>
        <div>
          <label className={css.label} htmlFor={`${id}-chapter`}>
            Chapter
          </label>
          <select
            id={`${id}-chapter`}
            className={css.field}
            value={chapter}
            onChange={({ target }) => props.onChapter(Number(target.value))}
          >
            {scenes.map((scene, index) => (
              <option key={index} value={index}>
                {nameOfChapter(scene, index)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <span className={css.label}>Moves with this shot</span>
      {belongings.map(({ kind, name, text }, index) => (
        <div key={index} className={css.sound}>
          <i className={`${css.dot} ${css[kind]}`} />
          <b>{name}</b>
          <span title={text}>{text}</span>
        </div>
      ))}
      {belongings.length === 0 && <p className={css.quiet}>No voice or effect.</p>}
      <div className={css.buttons}>
        <Button onClick={props.onAdd}>
          <Icon name="plus" size={11} />
          Shot after
        </Button>
        <Button
          disabled={isFirst}
          title={isFirst ? 'The chapter already starts with this shot' : 'Start a new chapter with this shot'}
          onClick={props.onSplit}
        >
          <Icon name="split" />
          Chapter here
        </Button>
        <Button
          className={css.whole}
          disabled={!props.onRemove}
          title={props.onRemove ? undefined : 'A cinematic keeps at least one shot'}
          onClick={props.onRemove}
        >
          <Icon name="remove" />
          Remove shot
        </Button>
      </div>
    </Panel>
  );
}

interface LengthProps {
  id: string;
  seconds: number;
  onChange: (seconds: number) => void;
}

/** What is typed counts when the field is left, so that "12" is not one second long on the way. */
function Length({ id, seconds, onChange }: LengthProps) {
  const [typed, setTyped] = useState<string>();
  const finish = () => {
    setTyped(undefined);
    const wanted = Number((typed ?? '').trim().replace(',', '.'));
    if (typed?.trim() && Number.isFinite(wanted) && wanted > 0) onChange(wanted);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') finish();
    else if (event.key === 'Escape') setTyped(undefined);
  };
  return (
    <div className={css.length}>
      <button
        type="button"
        className={css.step}
        aria-label="Half a second shorter"
        title="Half a second shorter"
        disabled={seconds <= SHORTEST_SHOT}
        onClick={() => onChange(seconds - LENGTH_STEP)}
      >
        <Icon name="minus" size={12} />
      </button>
      <label className={css.seconds}>
        <input
          id={id}
          aria-label="Length in seconds"
          inputMode="decimal"
          autoComplete="off"
          value={typed ?? secondsOf(seconds)}
          onChange={({ target }) => setTyped(target.value)}
          onBlur={finish}
          onKeyDown={onKeyDown}
        />
        s
      </label>
      <button
        type="button"
        className={css.step}
        aria-label="Half a second longer"
        title="Half a second longer"
        onClick={() => onChange(seconds + LENGTH_STEP)}
      >
        <Icon name="plus" size={12} />
      </button>
    </div>
  );
}
