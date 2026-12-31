import { useSyncExternalStore } from 'react';

/** The same width as in the style sheets. */
const phone = window.matchMedia('(max-width: 700px)');

function subscribe(listener: () => void) {
  phone.addEventListener('change', listener);
  return () => phone.removeEventListener('change', listener);
}

export const usePhone = () => useSyncExternalStore(subscribe, () => phone.matches);
