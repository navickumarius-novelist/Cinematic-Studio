import { type RefObject, useLayoutEffect, useRef, useState } from 'react';

import { rowBeingRead } from './place';

/** What stays on screen whether or not the cues are shown. */
export const STAYS = 'data-stays';

/** Shows and hides the cues. The row being read keeps its place while those around it come and go. */
export function useCues(view: RefObject<HTMLElement | null>) {
  const [cues, setCues] = useState(true);
  const reading = useRef<{ row: Element; top: number }>(undefined);

  useLayoutEffect(() => {
    const element = view.current;
    if (!element || !reading.current) return;
    const { row, top } = reading.current;
    reading.current = undefined;
    element.scrollBy(0, row.getBoundingClientRect().top - top);
  }, [cues, view]);

  const toggleCues = () => {
    const element = view.current;
    if (element) {
      const rows = [...element.querySelectorAll(`[${STAYS}]`)];
      const tops = rows.map((row) => row.getBoundingClientRect().top);
      const index = rowBeingRead(tops, element.getBoundingClientRect());
      const row = rows[index];
      reading.current = row && { row, top: tops[index] ?? 0 };
    }
    setCues(!cues);
  };
  return { cues, showCues: () => setCues(true), toggleCues };
}
