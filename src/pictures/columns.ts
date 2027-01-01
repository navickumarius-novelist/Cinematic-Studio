import type { Cinematic, Picture } from '../data/cinematic';
import { scenesOf } from '../editor/shots';
import { numberOf } from '../editor/words';
import { formatDay } from '../lib/time';
import type { ListColumn } from '../parts/list/List';
import { dayOf } from '../parts/list/look';
import { formatSize } from './upload';

const NOT_USED = 'Not used';
const NO_PROMPT = 'No prompt';
/** Comes after every other text, so that those without a value stand last. */
const LAST = '\uffff';

/** A picture with where it is used, as the list shows it. */
export interface Used extends Picture {
  /** The numbers of its shots and of their chapters: "02A" and "02". */
  shots: string[];
  chapters: string[];
}

export function usedPictures({ pictures = [], ...rest }: Cinematic): Used[] {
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

export const whereUsed = ({ shots }: Used) => shots.join(', ') || NOT_USED;

/** `now` is when the list was opened, for dates of another year. */
export function pictureColumns(cinematic: Cinematic, now: number): ListColumn<Used>[] {
  const titles = new Map(scenesOf(cinematic).map(({ title }, index) => [numberOf(index), title]));
  const nameOf = (chapter: string) => `${chapter} ${titles.get(chapter) ?? ''}`.trim();
  return [
    { key: 'name', name: 'Name', width: '150px', values: ({ name }) => [name], order: ({ name }) => name },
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
      button: true,
      values: ({ prompt }) => [prompt ? 'Has a prompt' : NO_PROMPT],
      text: ({ prompt }) => prompt ?? NO_PROMPT,
      none: NO_PROMPT,
      order: ({ prompt }) => prompt ?? LAST,
    },
    {
      key: 'size',
      name: 'Size',
      width: '76px',
      end: true,
      values: ({ size }) => [formatSize(size)],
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
