import { useSyncExternalStore } from 'react';

/** Addresses inside the studio. The part after # never reaches the server, so any of them loads. */
export const ALL_CINEMATICS = '#/';
export const cinematicAddress = (id: string) => `#/cinematic/${id}`;

/** The cinematic an address opens, or undefined for the list. */
export const openedIn = (address: string): string | undefined =>
  /^#\/cinematic\/([\w-]+)$/.exec(address)?.[1];

function subscribe(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

export const useOpened = () => useSyncExternalStore(subscribe, () => openedIn(location.hash));
