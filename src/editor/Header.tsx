import { useState } from 'react';

import { ConflictWindow } from '../library/ConflictWindow';
import { DetailsForm } from '../library/DetailsForm';
import { Button } from '../parts/Button';
import { Icon } from '../parts/Icon';
import { notBuilt } from '../parts/notBuilt';
import { SaveStatus } from '../parts/SaveStatus';
import type { Item } from '../saving/studio';
import css from './Header.module.css';

export function Header({ item, safe }: { item: Item; safe: boolean }) {
  const [open, setOpen] = useState<'details' | 'conflict'>();
  const close = () => setOpen(undefined);

  return (
    <header className={css.header}>
      <div className={css.title}>
        <h1 className={css.name}>{item.data.name}</h1>
        {!item.sample && (
          <button
            type="button"
            className={css.edit}
            aria-label="Rename"
            onClick={() => setOpen('details')}
          >
            <Icon name="edit" />
          </button>
        )}
      </div>
      {item.sample ? (
        <span className={css.sample}>Sample</span>
      ) : (
        <SaveStatus state={item.state} safe={safe} onConflict={() => setOpen('conflict')} />
      )}
      <button type="button" className={css.versions} {...notBuilt}>
        <Icon name="versions" />
        Versions
      </button>
      <Button main {...notBuilt}>
        <Icon name="export" />
        Export video
      </Button>
      {open === 'details' && <DetailsForm item={item} onClose={close} />}
      {open === 'conflict' && <ConflictWindow item={item} onClose={close} />}
    </header>
  );
}
