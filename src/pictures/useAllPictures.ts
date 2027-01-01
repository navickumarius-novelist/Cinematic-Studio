import { useMemo } from 'react';

import type { Cinematic } from '../data/cinematic';
import { useStudio } from '../saving/useStudio';
import { allPictures } from './columns';

/** The pictures of this cinematic, and those of all others that are not in it yet. */
export function useAllPictures(id: string, cinematic: Cinematic) {
  const { items } = useStudio();
  return useMemo(() => {
    const others = items.filter((item) => item.id !== id && !item.sample);
    return allPictures({ id, data: cinematic }, others);
  }, [items, id, cinematic]);
}

export type AllPictures = ReturnType<typeof useAllPictures>;
