import { Button } from '../parts/Button';
import { Window } from '../parts/Window';
import css from './RemoveWindow.module.css';
import type { Entry } from './script';

const names: Record<Entry['kind'], string> = {
  chapter: 'chapter heading',
  picture: 'picture',
  line: 'line',
  pause: 'silence',
  music: 'music',
  ambience: 'ambience',
  effect: 'effect',
};

interface RemoveWindowProps {
  kind: Entry['kind'];
  words: string;
  onRemove: () => void;
  onClose: () => void;
}

export function RemoveWindow({ kind, words, onRemove, onClose }: RemoveWindowProps) {
  return (
    <Window title={`Remove this ${names[kind]}?`} onClose={onClose}>
      {words && <p className={css.words}>{words}</p>}
      {kind === 'picture' && <p className={css.rest}>The words and sounds under it stay in the script.</p>}
      {kind === 'chapter' && <p className={css.rest}>Everything in the chapter stays in the script.</p>}
      <div className={css.buttons}>
        <Button onClick={onClose}>Cancel</Button>
        <Button removes onClick={onRemove}>
          Remove
        </Button>
      </div>
    </Window>
  );
}
