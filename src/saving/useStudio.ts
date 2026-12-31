import { useSyncExternalStore } from 'react';

import { Outbox } from './outbox';
import { service } from './service';
import { Studio } from './studio';

/** How often an open studio looks for changes made on another device. */
const LOOK_EVERY = 30_000;

/** How long to wait for another window. A phone may have put it to sleep in the middle of saving. */
const TURN_WITHIN = 10_000;

async function inTurn(work: () => Promise<void>) {
  let started = false;
  const start = () => {
    started = true;
    return work();
  };
  try {
    await navigator.locks.request('studio.save', { signal: AbortSignal.timeout(TURN_WITHIN) }, start);
  } catch (error) {
    if (started) throw error;
    // Sending the same change twice is harmless; the service recognises it.
    await work();
  }
}

export const studio = new Studio(service, new Outbox(localStorage), inTurn);

/** Starts saving and fetching. Called once, when the studio opens. */
export function startSaving() {
  const sync = () => void studio.sync();
  sync();
  window.addEventListener('online', sync);
  window.addEventListener('offline', () => studio.setOffline());
  window.addEventListener('storage', (event) => {
    if (!Outbox.owns(event.key)) return;
    const change = Outbox.removed(event);
    if (change) studio.finishedElsewhere(change);
    studio.refresh();
    sync();
  });
  // Also when it is put away: the phone may close it before the last words were sent.
  document.addEventListener('visibilitychange', sync);
  setInterval(() => {
    if (document.visibilityState === 'visible') sync();
  }, LOOK_EVERY);
}

export const useStudio = () => useSyncExternalStore(studio.subscribe, studio.getSnapshot);
