import { useSyncExternalStore } from 'react';

import { Outbox } from './outbox';
import { service } from './service';
import { Studio } from './studio';

/** How often an open studio looks for changes made on another device. */
const LOOK_EVERY = 30_000;

export const studio = new Studio(service, new Outbox(localStorage), (work) =>
  navigator.locks.request('studio.save', work),
);

/** Starts saving and fetching. Called once, when the studio opens. */
export function startSaving() {
  const sync = () => void studio.sync();
  sync();
  window.addEventListener('online', sync);
  window.addEventListener('offline', () => studio.setOffline());
  window.addEventListener('storage', (event) => {
    if (!Outbox.owns(event.key)) return;
    studio.refresh();
    sync();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') sync();
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') sync();
  }, LOOK_EVERY);
}

export const useStudio = () => useSyncExternalStore(studio.subscribe, studio.getSnapshot);
