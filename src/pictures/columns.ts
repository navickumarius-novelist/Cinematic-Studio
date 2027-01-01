import type { KeyedShot } from '../data/belonging';
import type { Cinematic, Picture } from '../data/cinematic';
import { scenesOf } from '../editor/shots';
import { numberOf } from '../editor/words';
import { formatDay } from '../lib/time';
import type { ListColumn } from '../parts/list/List';
import { dayOf } from '../parts/list/look';
import { bringIn, putInShot } from './pictures';
import { formatSize } from './upload';

const NOT_USED = 'Not used';
const MB = 1024 * 1024;
/** As it is shown, so that what reads 3.3 MB is found by 3.3. Smaller files need to be told apart more. */
const megabytes = (size: number) => {
  const steps = size < MB ? 100 : 10;
  return Math.round((size / MB) * steps) / steps;
};
const NO_PROMPT = 'No prompt';
/** The `key` of the column that says which cinematic a picture is in. */
export const CINEMATIC = 'cinematic';
/** Comes after every other text, so that those without a value stand last. */
const LAST = '\uffff';

/** A picture with where it is used, as the list shows it. */
export interface Used extends Picture {
  /** The numbers of its shots and of their chapters: "02A" and "02". */
  shots: string[];
  chapters: string[];
  /** Whether it is in the cinematic that is open. Of the others it is only known where they are. */
  own: boolean;
  /** The `id` of every cinematic it is in. */
  cinematics: string[];
}

/** The pictures of one cinematic, and where in it they are used. */
export function usedPictures({ pictures = [], ...rest }: Cinematic): Omit<Used, 'own' | 'cinematics'>[] {
  const scenes = scenesOf(rest);
  return pictures.map((picture) => {
    const shots: string[] = [];
    const chapters: string[] = [];
    scenes.forEach((scene, index) => {
      const own = scene.shots.filter((shot) => shot.picture === picture.id);
      shots.push(...own.map(({ id }) => id));
      if (own.length > 0) chapters.push(numberOf(index));
    });
    return { ...picture, shots, chapters };
  });
}

interface Kept {
  id: string;
  data: Cinematic;
}

/**
 * The pictures of the cinematic that is open, and those of all others. One that is in several of
 * them is the same file, and stands here once.
 */
export function allPictures(open: Kept, others: readonly Kept[]) {
  const rows = new Map<string, Used>();
  const own = usedPictures(open.data).map((picture) => ({ ...picture, own: true, cinematics: [open.id] }));
  const byFile = new Map<string, Used[]>();
  for (const row of own) {
    rows.set(row.id, row);
    byFile.set(row.file, [...(byFile.get(row.file) ?? []), row]);
  }
  for (const { id, data } of others) {
    for (const picture of data.pictures ?? []) {
      const known = byFile.get(picture.file);
      if (known) {
        for (const row of known) if (!row.cinematics.includes(id)) row.cinematics.push(id);
      } else {
        // Named by its file: in a copy of this cinematic, pictures have the same `id` as here.
        const row: Used = { ...picture, id: picture.file, shots: [], chapters: [], own: false, cinematics: [id] };
        rows.set(row.id, row);
        byFile.set(row.file, [row]);
      }
    }
  }
  return {
    open: open.id,
    rows: [...rows.values()],
    names: new Map([open, ...others].map(({ id, data }) => [id, data.name])),
  };
}

/** Puts a picture from the list into a shot. One of another cinematic comes into this one as well. */
export function takeInto(cinematic: Cinematic, shot: KeyedShot, picture: Used): Cinematic {
  if (picture.own) return putInShot(cinematic, shot.key, picture.id);
  const { file, small, name, size, width, height, prompt } = picture;
  const added: Picture = {
    ...{ id: crypto.randomUUID(), file, name, size, width, height, addedAt: Date.now() },
    ...(small !== undefined && { small }),
    ...(prompt !== undefined && { prompt }),
  };
  return bringIn(cinematic, added, { shot: shot.key, was: shot.picture });
}

export const whereUsed = ({ shots }: Pick<Used, 'shots'>) => shots.join(', ') || NOT_USED;

interface Shown {
  open: string;
  names: ReadonlyMap<string, string>;
}

/** `now` is when the list was opened, for dates of another year. */
export function pictureColumns(cinematic: Cinematic, { open, names }: Shown, now: number): ListColumn<Used>[] {
  const titles = new Map(scenesOf(cinematic).map(({ title }, index) => [numberOf(index), title]));
  const nameOf = (chapter: string) => `${chapter} ${titles.get(chapter) ?? ''}`.trim();
  const titleOf = (id: string) => names.get(id) ?? '';
  return [
    { key: 'name', name: 'Name', width: '150px', free: true, values: ({ name }) => [name], order: ({ name }) => name },
    {
      key: CINEMATIC,
      name: 'Cinematic',
      width: '120px',
      button: true,
      values: ({ cinematics }) => cinematics,
      text: ({ cinematics }) => cinematics.map(titleOf).join(', '),
      label: titleOf,
      always: [open],
      order: ({ cinematics }) => titleOf(cinematics[0]!),
    },
    {
      key: 'chapter',
      name: 'Chapter',
      width: '92px',
      button: true,
      values: ({ chapters }) => (chapters.length > 0 ? chapters : [NOT_USED]),
      text: ({ chapters }) => chapters.map(nameOf).join(', '),
      cell: ({ chapters }) => chapters.join(', ') || '–',
      label: nameOf,
      none: NOT_USED,
      order: ({ chapters }) => chapters[0] ?? LAST,
    },
    {
      key: 'shots',
      name: 'Shots',
      width: '84px',
      button: true,
      values: ({ shots }) => (shots.length > 0 ? shots : [NOT_USED]),
      text: whereUsed,
      none: NOT_USED,
      order: ({ shots }) => shots.join() || LAST,
    },
    {
      key: 'prompt',
      name: 'Prompt',
      width: 'minmax(0, 1fr)',
      free: true,
      values: ({ prompt }) => [prompt ?? NO_PROMPT],
      order: ({ prompt }) => prompt ?? LAST,
    },
    {
      key: 'size',
      name: 'Size',
      width: '76px',
      end: true,
      values: ({ size }) => [formatSize(size)],
      amount: { unit: 'MB', of: ({ size }) => megabytes(size) },
      order: ({ size }) => size,
    },
    {
      key: 'added',
      name: 'Added',
      width: '88px',
      end: true,
      button: true,
      dates: true,
      values: ({ addedAt }) => [dayOf(addedAt)],
      text: ({ addedAt }) => formatDay(addedAt, now),
      order: ({ addedAt }) => addedAt,
    },
  ];
}
