import { useState } from 'react';

import type { Cinematic } from '../data/cinematic';
import { ConflictWindow } from '../library/ConflictWindow';
import { DetailsForm } from '../library/DetailsForm';
import { Button } from '../parts/Button';
import { Icon } from '../parts/Icon';
import { notBuilt } from '../parts/notBuilt';
import { SaveStatus } from '../parts/SaveStatus';
import type { Item } from '../saving/studio';
import css from './Header.module.css';

interface HeaderProps {
  item: Item;
  safe: boolean;
  /** How many voice lines are heard together with another one. */
  overlaps: number;
  /** Missing while there is nothing to undo. */
  onUndo?: () => void;
  onDetails: (seen: Cinematic, data: Cinematic) => boolean;
}

export function Header({ item, safe, overlaps, onUndo, onDetails }: HeaderProps) {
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
      {overlaps > 0 && (
        <span className={css.overlaps}>
          <Icon name="warning" />
          {overlaps} voice lines overlap
        </span>
      )}
      {!item.sample && (
        <button
          type="button"
          className={css.action}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          disabled={!onUndo}
          onClick={onUndo}
        >
          <Icon name="undo" />
        </button>
      )}
      <button type="button" className={css.action} {...notBuilt}>
        <Icon name="versions" />
        Versions
      </button>
      <Button main {...notBuilt}>
        <Icon name="export" />
        Export video
      </Button>
      {open === 'details' && <DetailsForm item={item} onChange={onDetails} onClose={close} />}
      {open === 'conflict' && <ConflictWindow item={item} onClose={close} />}
    </header>
  );
}
