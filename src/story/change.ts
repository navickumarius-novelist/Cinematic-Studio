import type { Cinematic } from '../data/cinematic';
import {
  describeShot,
  moveChapter,
  moveShot,
  removeChapter,
  removeShot,
  renameChapter,
  scenesOf,
  setLength,
  splitChapter,
} from '../editor/shots';
import {
  type Edited,
  moveTo,
  remove,
  setContinues,
  setSpeaker,
  setText,
  soundsFollow,
  writeRows,
} from '../script/edit';
import { Refused } from './shape';
import {
  NOTHING_BEFORE,
  type StoryChapter,
  type StoryRow,
  type StoryShot,
  addPictures,
  checkAmount,
  checkGrowth,
  checked,
  entriesOf,
  oneLine,
  refOf,
  setRef,
  shotRef,
  toPictures,
  toRow,
  withRefs,
  withoutRefs,
} from './story';

/**
 * Changing a story, many things at once. Everything is called by the name it has in `toStory`, and
 * those names hold for the whole set of changes, however much has moved by then. Either all of it
 * is done or, with a `Refused`, nothing.
 */

export interface RowChanges {
  change?: { row: string; text?: string; speaker?: string; continues?: boolean }[];
  move?: { row: string; after: string }[];
  add?: { after: string; rows: StoryRow[] }[];
}

export interface ShotChanges {
  change_chapters?: { chapter: string; title: string }[];
  change_shots?: { shot: string; title?: string; description?: string; note?: string; length?: number }[];
  split_chapters?: { shot: string; title: string }[];
  move_chapters?: { chapter: string; after: string }[];
  move_shots?: { shot: string; after: string }[];
  add_shots?: { after?: string; shots: StoryShot[] }[];
  add_chapters?: { after?: string; chapters: StoryChapter[] }[];
}

export interface Removals {
  rows?: string[];
  shots?: string[];
  chapters?: string[];
}

/** Where a chapter goes that comes before all others. */
export const START = 'start';

const unknown = (what: string, ref: string) =>
  new Refused(
    `There is no ${what} "${ref}", or an earlier part of this change took it away. Read the cinematic for the names it has now.`,
  );

/** Things put after the same one stand in the order in which they were put there. */
class Order {
  private readonly next = new Map<string, string>();

  /** The last of those already put after this one, or itself. */
  end(ref: string): string {
    let last = ref;
    for (let next = this.next.get(last); next; next = this.next.get(last)) last = next;
    return last;
  }

  put(ref: string, after: string) {
    this.next.set(this.end(after), ref);
  }

  /** It moves away, and what was put after it stays behind. */
  leave(ref: string) {
    const own = this.next.get(ref);
    const before = [...this.next].find(([, next]) => next === ref)?.[0];
    this.next.delete(ref);
    if (before === undefined) return;
    if (own === undefined) this.next.delete(before);
    else this.next.set(before, own);
  }
}

/** Applies changes to a copy in which everything has its name. */
function change(original: Cinematic, work: (cinematic: Cinematic) => Cinematic): Cinematic {
  const changed = withoutRefs(work(withRefs(original)));
  checkGrowth(original, changed);
  return checked(changed);
}

/** The place of a row in the script. With `orShot`, also of a shot, which stands above its rows. */
function placeOf(cinematic: Cinematic, ref: string, orShot = false, entries = entriesOf(cinematic)): number {
  const at = entries.findIndex(({ kind, item }) =>
    kind === 'chapter' ? false : kind === 'picture' ? orShot && shotRef(item.key) === ref : refOf(item) === ref,
  );
  if (at < 0) throw unknown(orShot ? 'row or shot' : 'row', ref);
  return at;
}

/** A row that is new, or was made anew, needs its name. */
function keepRef({ cinematic, at }: Edited, ref: string): Cinematic {
  const entry = at === undefined ? undefined : entriesOf(cinematic)[at];
  if (entry) setRef(entry.item, ref);
  return cinematic;
}

function changeRow(
  cinematic: Cinematic,
  { row, text, speaker, continues }: NonNullable<RowChanges['change']>[number],
): Cinematic {
  const entries = entriesOf(cinematic);
  let now: Required<Edited> = { cinematic, at: placeOf(cinematic, row, false, entries) };
  const take = (edited: Edited | undefined, why: string) => {
    if (edited?.at === undefined) throw new Refused(`Row "${row}": ${why}`);
    now = { cinematic: edited.cinematic, at: edited.at };
  };
  const entry = entries[now.at]!;
  const goesOn = entry.kind === 'music' && Boolean(entry.item.continues);
  // What holds for a new row holds for the changed one. Words that are not sent stay, whatever they are.
  const wanted = toRow({
    kind: entry.kind as StoryRow['kind'],
    text: text ?? (goesOn || continues ? undefined : 'unchanged'),
    speaker,
    continues: continues ?? (goesOn || undefined),
  });
  if (continues !== undefined) take(setContinues(now.cinematic, now.at, continues), NOTHING_BEFORE);
  if (text !== undefined && !wanted.continues) {
    take(setText(now.cinematic, now.at, wanted.text), 'its words cannot be changed.');
  }
  if (wanted.speaker && speaker !== undefined) {
    take(setSpeaker(now.cinematic, now.at, wanted.speaker), 'it has no speaker.');
  }
  return continues === undefined ? now.cinematic : keepRef(now, row);
}

export const changeRows = (original: Cinematic, { change: changes = [], move = [], add = [] }: RowChanges) =>
  change(original, (cinematic) => {
    checkAmount([], add.flatMap(({ rows }) => rows));
    let now = cinematic;
    const order = new Order();
    for (const one of changes) now = changeRow(now, one);
    for (const { row, after } of move) {
      if (row === after) throw new Refused(`Row "${row}" cannot be moved after itself.`);
      const at = placeOf(now, row);
      placeOf(now, after, true);
      order.leave(row);
      const moved = moveTo(now, at, placeOf(now, order.end(after), true));
      order.put(row, after);
      // Nothing to do when it already stands there.
      if (moved) now = moved.cinematic;
    }
    add.forEach(({ after, rows }, index) => {
      placeOf(now, after, true);
      const written = writeRows(now, placeOf(now, order.end(after), true), rows.map(toRow));
      if (!written) throw new Refused(NOTHING_BEFORE);
      const ref = `new ${index}`;
      now = keepRef(written, ref);
      order.put(ref, after);
    });
    return now;
  });

function findShot(cinematic: Cinematic, ref: string) {
  for (const [chapter, { shots }] of scenesOf(cinematic).entries()) {
    const at = shots.findIndex(({ key }) => shotRef(key) === ref);
    if (at >= 0) return { chapter, at, key: shots[at]!.key };
  }
  throw unknown('shot', ref);
}

function findChapter(cinematic: Cinematic, ref: string): number {
  const at = scenesOf(cinematic).findIndex((scene) => refOf(scene) === ref);
  if (at < 0) throw unknown('chapter', ref);
  return at;
}

const isChapter = (ref: string) => ref.startsWith('c');

/** How many shots there are before this chapter. */
const shotsBefore = (cinematic: Cinematic, chapter: number) =>
  scenesOf(cinematic)
    .slice(0, chapter)
    .reduce((count, { shots }) => count + shots.length, 0);

function changeShot(
  cinematic: Cinematic,
  { shot, length, title, description, note }: NonNullable<ShotChanges['change_shots']>[number],
): Cinematic {
  const { key } = findShot(cinematic, shot);
  const now = describeShot(cinematic, key, {
    ...(title !== undefined && { title: oneLine(title) }),
    ...(description !== undefined && { description: description.trim() }),
    ...(note !== undefined && { note: note.trim() }),
  });
  // Undefined when it is that long already.
  return length === undefined ? now : (setLength(now, key, length)?.cinematic ?? now);
}

/** After a shot, or after a chapter's heading, which makes it the first shot there. */
function shotPlace(cinematic: Cinematic, after: string) {
  if (isChapter(after)) return { chapter: findChapter(cinematic, after), at: 0 };
  const { chapter, at } = findShot(cinematic, after);
  return { chapter, at: at + 1 };
}

function moveChapters(cinematic: Cinematic, moves: ShotChanges['move_chapters'] = [], order: Order): Cinematic {
  let now = cinematic;
  for (const { chapter, after } of moves) {
    if (chapter === after) throw new Refused(`Chapter "${chapter}" cannot be moved after itself.`);
    const at = findChapter(now, chapter);
    if (after !== START) findChapter(now, after);
    order.leave(chapter);
    const last = order.end(after);
    now = moveChapter(now, at, last === START ? undefined : findChapter(now, last)) ?? now;
    order.put(chapter, after);
  }
  return now;
}

function moveShots(cinematic: Cinematic, moves: ShotChanges['move_shots'] = [], order: Order): Cinematic {
  let now = cinematic;
  for (const { shot, after } of moves) {
    if (shot === after) throw new Refused(`Shot "${shot}" cannot be moved after itself.`);
    const { key } = findShot(now, shot);
    shotPlace(now, after);
    order.leave(shot);
    now = moveShot(now, key, shotPlace(now, order.end(after)))?.cinematic ?? now;
    order.put(shot, after);
  }
  return now;
}

/**
 * On the timeline, music and ambience keep their time when shots change. An assistant knows no
 * times, only under which shot they start, so here they stay there.
 */
function withSounds(cinematic: Cinematic, work: (cinematic: Cinematic) => Cinematic): Cinematic {
  const changed = work(cinematic);
  // Chapters count too: a sound plays to the end of its own.
  const times = ({ shots, chapters }: Cinematic) =>
    JSON.stringify([shots.map(({ key, start, duration }) => [key, start, duration]), chapters.map(({ start }) => start)]);
  return times(changed) === times(cinematic) ? changed : soundsFollow(cinematic, changed);
}

export const changeShots = (original: Cinematic, changes: ShotChanges) =>
  change(original, (cinematic) => {
    const { add_shots: more = [], add_chapters: others = [] } = changes;
    checkAmount([...more, ...others.flatMap(({ chapters }) => chapters)].flatMap(({ shots }) => shots));
    let now = cinematic;
    for (const { chapter, title } of changes.change_chapters ?? []) {
      now = renameChapter(now, findChapter(now, chapter), oneLine(title));
    }
    now = withSounds(now, (from) => (changes.change_shots ?? []).reduce(changeShot, from));
    for (const { shot, title } of changes.split_chapters ?? []) {
      const { chapter, key } = findShot(now, shot);
      const split = splitChapter(now, key);
      if (!split) throw new Refused(`A chapter already begins with shot "${shot}". Change its title instead.`);
      now = renameChapter(split.cinematic, chapter + 1, oneLine(title));
    }

    const chapterOrder = new Order();
    const shotOrder = new Order();
    now = withSounds(now, (from) =>
      moveShots(moveChapters(from, changes.move_chapters, chapterOrder), changes.move_shots, shotOrder),
    );

    for (const { after, shots } of more) {
      if (after !== undefined) shotPlace(now, after);
      const last = after === undefined ? undefined : shotOrder.end(after);
      const to = last === undefined ? undefined : shotPlace(now, last);
      const place = to ? shotsBefore(now, to.chapter) + to.at : now.shots.length;
      now = addPictures(now, place, toPictures(shots), last !== undefined && isChapter(last));
      if (after !== undefined) shotOrder.put(shotRef(now.shots[place + shots.length - 1]?.key), after);
    }

    for (const [index, { after, chapters }] of others.entries()) {
      if (after !== undefined && after !== START) findChapter(now, after);
      const last = after === undefined ? undefined : chapterOrder.end(after);
      const at =
        last === undefined ? scenesOf(now).length : last === START ? 0 : findChapter(now, last) + 1;
      const pictures = chapters.flatMap(({ title, shots }) => toPictures(shots, title));
      now = addPictures(now, shotsBefore(now, at), pictures);
      const ref = `new ${index}`;
      const added = now.chapters[at + chapters.length - 1];
      if (added) setRef(added, ref);
      if (after !== undefined) chapterOrder.put(ref, after);
    }
    return now;
  });

/** A shot goes with what stands under it. A chapter's heading goes, and its shots stay. */
export const removeParts = (original: Cinematic, { rows = [], shots = [], chapters = [] }: Removals) =>
  change(original, (cinematic) => {
    for (const shot of shots) findShot(cinematic, shot);
    for (const chapter of chapters) findChapter(cinematic, chapter);
    let now = cinematic;
    for (const row of new Set(rows)) now = remove(now, placeOf(now, row))!.cinematic;
    now = withSounds(now, (from) =>
      [...new Set(shots)].reduce((rest, shot) => {
        const removed = removeShot(rest, findShot(rest, shot).key);
        if (!removed) throw new Refused('The last shot of a cinematic cannot be removed.');
        return removed.cinematic;
      }, from),
    );
    for (const chapter of new Set(chapters)) {
      // It is already gone when all its shots were removed.
      const at = scenesOf(now).findIndex((scene) => refOf(scene) === chapter);
      if (at < 0) continue;
      const removed = removeChapter(now, at);
      if (!removed) throw new Refused('The only chapter of a cinematic cannot be removed. Change its title instead.');
      now = removed.cinematic;
    }
    return now;
  });
