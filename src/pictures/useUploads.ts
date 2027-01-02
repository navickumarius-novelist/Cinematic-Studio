import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react';

import type { Cinematic } from '../data/cinematic';
import { studio } from '../saving/useStudio';
import { type Goal, bringIn } from './pictures';
import { type Answer, type Round, type Upload, UploadDesk } from './uploadDesk';

const desk = new UploadDesk(studio);

const warn = (event: BeforeUnloadEvent) => event.preventDefault();
desk.subscribe(() => {
  if (desk.busy) window.addEventListener('beforeunload', warn);
  else window.removeEventListener('beforeunload', warn);
});

/**
 * Pictures and sounds on their way into one cinematic. `make` changes it, and gives false when something else
 * was changed first. What it gets as `keep` has to be in everything that Undo goes back to as well.
 */
export function useUploads(
  id: string,
  data: Cinematic,
  make: (next: Cinematic, written?: string, keep?: (before: Cinematic) => Cinematic) => boolean,
) {
  const arriving = useSyncExternalStore(desk.subscribe, () => desk.of(id));
  useLayoutEffect(() =>
    desk.open(id, {
      data,
      land(picture, goal) {
        const next = bringIn(data, picture, goal);
        // One that took the place of another is no new picture, and Undo brings the other one back.
        const isNew = next.pictures?.some((one) => one.id === picture.id);
        return make(next, undefined, isNew ? (before) => bringIn(before, picture, { again: goal.again }) : undefined);
      },
      change: make,
    }),
  );

  const { uploads, refused, clashes } = arriving;
  return {
    arriving,
    /** Only the pictures. */
    uploads: useMemo(() => uploads.filter(({ sound }) => !sound), [uploads]),
    failedSounds: useMemo(() => uploads.filter(({ sound, failed }) => sound && failed), [uploads]),
    refused,
    clashes,
    answer: (answers: readonly Answer[]) => desk.answer(id, answers),
    upload: (files: readonly File[], goal?: Goal) => desk.upload(id, files, goal),
    retry: (upload: Upload) => desk.retry(id, upload.id),
    discard: (upload: Upload) => desk.discard(id, upload.id),
    dismiss: () => desk.dismiss(id),
    seen: (round: Round) => desk.seen(id, round),
  };
}

export type Uploads = ReturnType<typeof useUploads>;
