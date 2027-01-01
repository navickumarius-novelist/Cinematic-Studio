import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { SHOT } from '../editor/useShotDrag';

/** Marks the big picture, where a file goes into the current shot. */
export const DROP_HERE = 'data-drop-here';

/** Where files from the computer would land: the current shot, one on the timeline, or nowhere. */
export type Landing = 'here' | { shot: string };

export interface Dragged {
  /** Several at once only go into Pictures. */
  several: boolean;
  landing?: Landing;
}

const hasFiles = ({ dataTransfer }: DragEvent) => Boolean(dataTransfer?.types.includes('Files'));

function look({ target, dataTransfer }: DragEvent): Dragged {
  const element = target instanceof Element ? target : undefined;
  const shot = element?.closest(`[${SHOT}]`)?.getAttribute(SHOT);
  const landing = shot ? { shot } : element?.closest(`[${DROP_HERE}]`) ? 'here' : undefined;
  const files = [...(dataTransfer?.items ?? [])].filter(({ kind }) => kind === 'file');
  return { several: files.length > 1, landing };
}

/**
 * Files dragged in from the computer. One that misses does nothing: the browser would open it and
 * leave the studio. `onDrop` is missing where nothing can be added.
 */
export function useFileDrop(onDrop: ((files: File[], landing: Landing | undefined) => void) | undefined) {
  const [dragged, setDragged] = useState<Dragged>();
  const latest = useRef(onDrop);
  useLayoutEffect(() => {
    latest.current = onDrop;
  });

  useEffect(() => {
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (!latest.current) {
        event.dataTransfer!.dropEffect = 'none';
        return;
      }
      event.dataTransfer!.dropEffect = 'copy';
      const now = look(event);
      // Told many times a second, mostly with nothing new.
      setDragged((last) => (JSON.stringify(last) === JSON.stringify(now) ? last : now));
    };
    const leave = (event: DragEvent) => {
      if (event.relatedTarget === null) setDragged(undefined);
    };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDragged(undefined);
      const files = [...(event.dataTransfer?.files ?? [])];
      if (files.length > 0) latest.current?.(files, look(event).landing);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);

  return dragged;
}
