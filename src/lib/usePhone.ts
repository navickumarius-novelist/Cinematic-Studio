import { useSyncExternalStore } from 'react';

function mediaHook(query: string) {
  const media = window.matchMedia(query);
  const subscribe = (listener: () => void) => {
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  };
  return () => useSyncExternalStore(subscribe, () => media.matches);
}

/** The same width as in the style sheets. */
export const usePhone = mediaHook('(max-width: 700px)');

/** Used with a finger. Also true for a phone turned sideways, which is wider than `usePhone`. */
export const useTouch = mediaHook('(pointer: coarse)');

/**
 * A phone held either way. By touch and not by width alone, so a narrow window on the computer keeps
 * the editor.
 */
export const useHandheld = mediaHook(
  '(pointer: coarse) and (max-width: 700px), (pointer: coarse) and (max-height: 500px)',
);
