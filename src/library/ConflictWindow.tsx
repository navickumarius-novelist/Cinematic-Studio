import type { Cinematic } from '../data/cinematic';
import { formatChanged, formatClock } from '../lib/time';
import { Button } from '../parts/Button';
import { Window } from '../parts/Window';
import type { Choice, Item } from '../saving/studio';
import { studio, useStudio } from '../saving/useStudio';
import css from './ConflictWindow.module.css';
import { shotCount } from './words';

export function ConflictWindow({ item, onClose }: { item: Item; onClose: () => void }) {
  const { now } = useStudio();
  if (!item.conflict) return null;
  const pick = (choice: Choice) => {
    studio.resolve(item.id, choice);
    onClose();
  };
  return (
    <Window title="Changed in two places" onClose={onClose}>
      <div className={css.choice}>
        <p>Pick the one to continue with. The other one is kept too.</p>
        <div className={css.versions}>
          <Version
            place="This device"
            data={item.data}
            changed={formatChanged(item.changedAt, now)}
            onPick={() => pick('mine')}
          />
          <Version
            place="Other device"
            data={item.conflict.data}
            changed={formatChanged(item.conflict.changedAt, now)}
            onPick={() => pick('theirs')}
          />
        </div>
        <Button main onClick={() => pick('both')}>
          Keep both as separate cinematics
        </Button>
      </div>
    </Window>
  );
}

interface VersionProps {
  place: string;
  data: Cinematic;
  changed: string;
  onPick: () => void;
}

function Version({ place, data, changed, onPick }: VersionProps) {
  return (
    <section className={css.version} aria-label={place}>
      <div className={css.where}>
        <b>{place}</b>
        <br />
        {changed}
      </div>
      <div className={css.what}>
        <b>{data.name}</b>
        {data.description && <span className={css.description}>{data.description}</span>}
        <span className={css.where}>
          {formatClock(data.duration)} · {shotCount(data)}
        </span>
      </div>
      <Button onClick={onPick}>Use this one</Button>
    </section>
  );
}
