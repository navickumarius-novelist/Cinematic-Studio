import { useId } from 'react';

import type { KeyedShot } from '../data/belonging';
import { MAX_NAME } from '../data/check';
import { secondsOf } from '../lib/time';
import { Button } from '../parts/Button';
import { Icon } from '../parts/Icon';
import { Panel } from './Panel';
import css from './Panel.module.css';
import type { Scene } from './shots';
import { numberOf } from './words';

interface ChapterPanelProps {
  scene: Scene;
  at: number;
  /** Just added: it gets the cursor. */
  isNew: boolean;
  onBusy: () => void;
  onTitle: (title: string) => void;
  onWritten: () => void;
  onShot: (shot: KeyedShot) => void;
  onAdd: () => void;
  /** Missing for the only chapter. */
  onRemove?: () => void;
  onClose: () => void;
}

export function ChapterPanel(props: ChapterPanelProps) {
  const { scene, at, isNew, onTitle, onWritten, onShot, onRemove } = props;
  const { shots } = scene;
  const id = useId();

  return (
    <Panel title={`Chapter ${numberOf(at)}`} onBusy={props.onBusy} onClose={props.onClose}>
      <label className={css.label} htmlFor={id}>
        Title
      </label>
      <input
        id={id}
        className={css.field}
        placeholder="Chapter title"
        value={scene.title}
        maxLength={MAX_NAME}
        autoComplete="off"
        autoFocus={isNew}
        onChange={({ target }) => onTitle(target.value)}
        onBlur={onWritten}
      />
      <p className={css.count}>
        {shots.length} {shots.length === 1 ? 'shot' : 'shots'} · {secondsOf(scene.duration)} s
      </p>
      <ul className={css.shots}>
        {shots.map((shot) => (
          <li key={shot.key}>
            <button type="button" onClick={() => onShot(shot)}>
              <b>{shot.id}</b>
              <span>{shot.title || 'Untitled'}</span>
              {secondsOf(shot.duration)} s
            </button>
          </li>
        ))}
      </ul>
      <div className={css.buttons}>
        <Button className={css.whole} onClick={props.onAdd}>
          <Icon name="plus" size={11} />
          Shot at the end
        </Button>
        <Button
          className={css.whole}
          disabled={!onRemove}
          title={onRemove ? undefined : 'A cinematic keeps at least one chapter'}
          onClick={onRemove}
        >
          <Icon name="remove" />
          Remove chapter, keep shots
        </Button>
      </div>
    </Panel>
  );
}
