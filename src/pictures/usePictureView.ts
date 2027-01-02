import { useState } from 'react';

import type { ListView } from '../parts/list/List';

const VIEW = 'studio.pictures';

/** Pictures as a grid or as rows, as it was left on this device. */
export function usePictureView() {
  const [view, setView] = useState<ListView>(() => (localStorage.getItem(VIEW) === 'table' ? 'table' : 'grid'));
  const show = (next: ListView) => {
    setView(next);
    try {
      localStorage.setItem(VIEW, next);
    } catch {
      // Only the choice of view is forgotten.
    }
  };
  return [view, show] as const;
}
