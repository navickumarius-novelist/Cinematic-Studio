import type { SaveState } from '../saving/studio';
import css from './SaveStatus.module.css';

const words: Record<Exclude<SaveState, 'conflict'>, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  offline: 'Offline. Will save when you are back online',
  signedOut: 'Signed out. Will save after you sign in',
  failed: 'Not saved yet. Trying again',
};

interface SaveStatusProps {
  state: SaveState;
  /** False when waiting work would be lost with the window. */
  safe: boolean;
  onConflict?: () => void;
}

export function SaveStatus({ state, safe, onConflict }: SaveStatusProps) {
  if (state === 'conflict') {
    return (
      <button type="button" className={css.conflict} onClick={onConflict}>
        <span className={css.dot} />
        Changed in two places
      </button>
    );
  }
  const calm = safe && (state === 'saved' || state === 'saving');
  return (
    <span className={`${css.status} ${calm ? css.calm : ''}`} role="status">
      {!calm && <span className={css.dot} />}
      {safe ? words[state] : 'Not saved yet. Keep this window open'}
      {state === 'signedOut' && (
        <button type="button" className={css.link} onClick={() => location.reload()}>
          Sign in
        </button>
      )}
    </span>
  );
}
