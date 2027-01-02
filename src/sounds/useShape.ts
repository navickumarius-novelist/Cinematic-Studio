import { useEffect, useState } from 'react';

import type { Sound } from '../data/cinematic';
import { read } from '../pictures/upload';
import { type Heard, listen } from './listen';

/** Shapes of files that were listened to only now. */
const known = new Map<string, Promise<Heard | undefined>>();
let last: Promise<unknown> = Promise.resolve();

/** One after another, because an open sound takes much more memory than its file. */
function hear(file: string): Promise<Heard | undefined> {
  const before = known.get(file);
  if (before) return before;
  const heard = last.then(async () => listen(await read(file))).catch(() => {
    // Without a connection, for example. Tried again the next time it is shown.
    known.delete(file);
    return undefined;
  });
  known.set(file, heard);
  last = heard;
  return heard;
}

/**
 * The shape of a sound. One that an assistant put in comes without, because only a browser can open
 * a sound. It is not saved: that would be a change to the cinematic while the assistant works on it.
 */
export function useShape({ file, duration, peaks }: Sound): Heard {
  const [found, setFound] = useState<{ file: string; heard: Heard }>();
  useEffect(() => {
    if (peaks !== '') return;
    let wanted = true;
    void hear(file).then((heard) => {
      if (wanted && heard) setFound({ file, heard });
    });
    return () => void (wanted = false);
  }, [file, peaks]);
  return peaks === '' && found?.file === file ? found.heard : { duration, peaks };
}
