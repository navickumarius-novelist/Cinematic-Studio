import { useSyncExternalStore } from 'react';

/** False in browsers that keep it from websites, such as Safari on an iPhone. */
export const canFillScreen = () => document.fullscreenEnabled === true;

/**
 * Shows one thing on the whole screen, or puts it back. The picture can be opened while the studio
 * itself is full screen; putting it back then returns to the studio, still full screen.
 */
export function toggleFullScreen(element: Element) {
  const change =
    document.fullscreenElement === element
      ? document.exitFullscreen()
      : element.requestFullscreen({ navigationUI: 'hide' });
  // A browser may refuse; everything then simply stays as it is.
  change.catch(() => undefined);
}

function subscribe(listener: () => void) {
  document.addEventListener('fullscreenchange', listener);
  return () => document.removeEventListener('fullscreenchange', listener);
}

/** Whether the studio as a whole fills the screen. It can also be left with the phone's own Back. */
export const useStudioFillsScreen = () =>
  useSyncExternalStore(subscribe, () => document.fullscreenElement === document.documentElement);
