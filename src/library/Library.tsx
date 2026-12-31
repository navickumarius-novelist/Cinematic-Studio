import { useState } from 'react';

import { cinematicAddress } from '../lib/address';
import { canFillScreen, toggleFullScreen, useStudioFillsScreen } from '../lib/fullScreen';
import { formatChanged, formatClock } from '../lib/time';
import { usePhone, useTouch } from '../lib/usePhone';
import { Button } from '../parts/Button';
import { Icon } from '../parts/Icon';
import { Logo } from '../parts/Logo';
import { SaveStatus } from '../parts/SaveStatus';
import { ShotPicture } from '../parts/ShotPicture';
import { Sidebar } from '../parts/Sidebar';
import { SignIn } from '../parts/SignIn';
import type { Item, SaveState, Snapshot } from '../saving/studio';
import { useStudio } from '../saving/useStudio';
import { ConflictWindow } from './ConflictWindow';
import { DetailsForm } from './DetailsForm';
import css from './Library.module.css';
import { lengthAndShots, shotCount } from './words';

type View = 'covers' | 'list';
const VIEW = 'studio.view';

interface Open {
  window: 'new' | 'details' | 'conflict';
  id?: string;
}

/** All cinematics. */
export function Library() {
  const snapshot = useStudio();
  const phone = usePhone();
  const touch = useTouch();
  const [chosen, setChosen] = useState<View>(() =>
    localStorage.getItem(VIEW) === 'list' ? 'list' : 'covers',
  );
  const [open, setOpen] = useState<Open>();
  const view = phone ? 'covers' : chosen;
  const item = snapshot.items.find(({ id }) => id === open?.id);
  const create = () => setOpen({ window: 'new' });
  const close = () => setOpen(undefined);

  const show = (next: View) => {
    setChosen(next);
    try {
      localStorage.setItem(VIEW, next);
    } catch {
      // Only the choice of view is forgotten.
    }
  };

  const entries = snapshot.items.map((entry) => (
    <Entry
      key={entry.id}
      item={entry}
      view={view}
      safe={snapshot.safe}
      now={snapshot.now}
      onEdit={() => setOpen({ window: 'details', id: entry.id })}
      onConflict={() => setOpen({ window: 'conflict', id: entry.id })}
    />
  ));

  return (
    <div className={css.library}>
      {!phone && <Sidebar />}
      <main className={css.main}>
        <header className={css.header}>
          {phone && <Logo className={css.logo} />}
          <h1>All cinematics</h1>
          {!phone && (
            <div className={css.views} role="group" aria-label="View">
              <ViewButton view="covers" label="Covers" chosen={view} onChoose={show} />
              <ViewButton view="list" label="List" chosen={view} onChoose={show} />
            </div>
          )}
          {touch && canFillScreen() && <FullScreenButton />}
          {!phone && (
            <Button main onClick={create}>
              <Icon name="plus" />
              New cinematic
            </Button>
          )}
        </header>
        <Notice snapshot={snapshot} />
        {view === 'list' ? (
          <div className={css.list}>
            <div className={`${css.row} ${css.columns}`}>
              <span />
              <span>Name</span>
              <span className={css.number}>Length</span>
              <span className={css.number}>Shots</span>
              <span>Changed</span>
            </div>
            {entries}
          </div>
        ) : (
          <div className={css.covers}>{entries}</div>
        )}
        {phone && (
          <button type="button" className={css.new} aria-label="New cinematic" onClick={create}>
            <Icon name="plus" size={22} />
          </button>
        )}
      </main>
      {open?.window === 'new' && <DetailsForm onClose={close} />}
      {open?.window === 'details' && item && <DetailsForm item={item} onClose={close} />}
      {open?.window === 'conflict' && item && <ConflictWindow item={item} onClose={close} />}
    </div>
  );
}

function FullScreenButton() {
  const filled = useStudioFillsScreen();
  return (
    <button
      type="button"
      className={css.fullScreen}
      aria-label={filled ? 'Leave full screen' : 'Full screen'}
      onClick={() => toggleFullScreen(document.documentElement)}
    >
      <Icon name={filled ? 'leaveFullScreen' : 'fullScreen'} size={16} />
    </button>
  );
}

interface ViewButtonProps {
  view: View;
  label: string;
  chosen: View;
  onChoose: (view: View) => void;
}

function ViewButton({ view, label, chosen, onChoose }: ViewButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={view === chosen}
      onClick={() => onChoose(view)}
    >
      <Icon name={view} />
    </button>
  );
}

const reach = {
  offline: 'You are offline.',
  signedOut: 'You are signed out.',
  failed: 'The studio cannot reach your saved cinematics.',
};

/** Says so when the list may be incomplete. Waiting changes speak for themselves in their entry. */
function Notice({ snapshot: { loaded, trouble, safe } }: { snapshot: Snapshot }) {
  if (!safe) {
    return (
      <p className={css.notice} role="status">
        Some changes are not saved yet, and this device has no room to keep them. Keep this window open.
        {trouble === 'signedOut' && <SignIn safe={safe} />}
      </p>
    );
  }
  if (!trouble) return loaded ? null : <p className={css.notice}>Loading…</p>;
  return (
    <p className={css.notice} role="status">
      {reach[trouble]}{' '}
      {loaded ? 'Changes from other devices will show later.' : 'Your saved cinematics will show later.'}
      {trouble === 'signedOut' && <SignIn safe={safe} />}
    </p>
  );
}

const waiting: Partial<Record<SaveState, string>> = {
  saving: 'Saving…',
  offline: 'Waiting to save',
  signedOut: 'Waiting to save',
  failed: 'Waiting to save',
};

interface EntryProps {
  item: Item;
  view: View;
  safe: boolean;
  now: number;
  onEdit: () => void;
  onConflict: () => void;
}

function Entry({ item, view, safe, now, onEdit, onConflict }: EntryProps) {
  const { data, state } = item;
  const palette = data.shots[0]?.palette;
  const cover = palette ? (
    <ShotPicture palette={palette} className={css.cover} />
  ) : (
    <span className={`${css.cover} ${css.noCover}`}>
      <Icon name="cinematics" size={22} />
    </span>
  );
  // The picture leads to the same place as the name, so it is left out of the way of the keyboard.
  const picture = (
    <a href={cinematicAddress(item.id)} tabIndex={-1} aria-hidden="true">
      {cover}
    </a>
  );
  const name = (
    <a href={cinematicAddress(item.id)} className={css.name} title={data.name}>
      {data.name}
    </a>
  );
  const edit = !item.sample && (
    <button type="button" className={css.edit} aria-label={`Rename ${data.name}`} onClick={onEdit}>
      <Icon name="edit" />
    </button>
  );
  const changed =
    state === 'conflict' ? (
      <SaveStatus state={state} safe={safe} onConflict={onConflict} />
    ) : state === 'saved' ? (
      <span>{item.sample ? 'Sample' : formatChanged(item.changedAt, now)}</span>
    ) : (
      <span className={css.waiting}>{safe ? waiting[state] : 'Keep this window open'}</span>
    );

  if (view === 'list') {
    return (
      <article className={css.row}>
        {picture}
        <span className={css.details}>
          {name}
          <span className={css.description}>{data.description || 'No description'}</span>
        </span>
        <span className={css.number}>
          {data.shots.length > 0 ? formatClock(data.duration) : '–'}
        </span>
        <span className={css.number}>{shotCount(data)}</span>
        <span className={css.changed}>{changed}</span>
        {edit}
      </article>
    );
  }
  return (
    <article className={css.card}>
      {picture}
      <div className={css.title}>
        {name}
        {edit}
      </div>
      <div className={css.facts}>
        <span>{lengthAndShots(data)}</span>
        {changed}
      </div>
    </article>
  );
}
