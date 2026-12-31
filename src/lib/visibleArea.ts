import { useSyncExternalStore } from 'react';

function subscribe(listener: () => void) {
  const view = window.visualViewport;
  view?.addEventListener('resize', listener);
  view?.addEventListener('scroll', listener);
  return () => {
    view?.removeEventListener('resize', listener);
    view?.removeEventListener('scroll', listener);
  };
}

/** Compared as text, because a new object each time would count as a change. */
function look(): string {
  const view = window.visualViewport;
  // Magnified with two fingers it says what is looked at, not what the keyboard leaves free.
  return view && view.scale < 1.01 ? `${view.offsetTop} ${view.height}` : '';
}

/** The part of the page that the on-screen keyboard leaves free. The page itself stays as tall as before. */
export function useVisibleArea(): { top: number; height: number } | undefined {
  const [top, height] = useSyncExternalStore(subscribe, look).split(' ').map(Number);
  return top === undefined || height === undefined ? undefined : { top, height };
}
