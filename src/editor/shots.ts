import { type KeyedShot, complete, keyed, latestStart, lengthWith, round, withoutUnused } from '../data/belonging';
import { type Chapter, type Cinematic, type InShot, type Line, NO_PICTURE } from '../data/cinematic';
import { clamp } from '../lib/time';
import { shotNumber } from '../script/board';
import { SHORTEST_PICTURE } from '../script/edit';

/**
 * The rules of editing shots and chapters on the timeline. Each takes a cinematic and gives the
 * changed one. Undefined means that it cannot be done, or that nothing would change.
 *
 * What belongs to a shot moves with it. Music and ambience are never touched.
 */

/** All in seconds. */
export const SHORTEST_SHOT = 0.5;
export const LONGEST_SHOT = 600;
export const LENGTH_STEP = 0.5;

/** A chapter with its shots. Its place in the list is what names it. */
export interface Scene extends Chapter {
  shots: KeyedShot[];
}

export interface Changed {
  cinematic: Cinematic;
  /** The shot to go on with. */
  shot: string;
  /** What to tell about the change, when it took something away. */
  say?: string;
}

const named = (title: string) => (title ? `Chapter “${title}”` : 'A chapter without a title');

/** The chapters in order, each with its shots. Every shot is in exactly one of them. */
export function scenesOf({ chapters, shots }: Cinematic): Scene[] {
  const scenes: Scene[] = [...chapters]
    .sort((a, b) => a.start - b.start)
    .map((chapter) => ({ ...chapter, shots: [] }));
  for (const shot of keyed(shots)) {
    const scene = scenes.findLast(({ start }) => start <= shot.start) ?? scenes[0];
    if (scene) scene.shots.push(shot);
    else scenes.push({ title: '', start: 0, duration: 0, shots: [shot] });
  }
  return scenes;
}

/** Puts the shots one after another in this order, and takes along what belongs to them. */
function inOrder(cinematic: Cinematic, scenes: readonly Scene[]): Cinematic {
  const before = new Map(cinematic.shots.map(({ key, start }) => [key, start]));
  const moved = new Map<string, number>();
  const chapters: Chapter[] = [];
  const shots: KeyedShot[] = [];
  let end = 0;
  for (const { shots: own, ...chapter } of scenes) {
    // A chapter goes away with its last shot.
    if (own.length === 0) continue;
    const start = end;
    own.forEach((shot, index) => {
      moved.set(shot.key, end - (before.get(shot.key) ?? end));
      shots.push({ ...shot, id: shotNumber(chapters.length, index), start: end });
      end = round(end + shot.duration);
    });
    chapters.push({ ...chapter, start, duration: round(end - start) });
  }

  const carry = <T extends InShot>(items: readonly T[]): T[] =>
    items
      .filter(({ shot }) => shot === undefined || moved.has(shot))
      .map((item) => ({ ...item, start: round(item.start + (moved.get(item.shot ?? '') ?? 0)) }))
      .sort((a, b) => a.start - b.start);

  const lines = carry(cinematic.lines);
  const duration = lengthWith(end, lines);
  const last = chapters.at(-1);
  if (last) last.duration = round(duration - last.start);
  const result = { ...cinematic, duration, chapters, shots, lines, effects: carry(cinematic.effects) };
  if (cinematic.pauses) result.pauses = carry(cinematic.pauses);
  return withoutUnused(result);
}

/** The same shots, with what belongs to them in order and the whole as long as it has to be by now. */
export const settled = (cinematic: Cinematic): Cinematic =>
  cinematic.shots.length > 0 ? inOrder(cinematic, scenesOf(cinematic)) : cinematic;

interface Found {
  cinematic: Cinematic;
  scenes: Scene[];
  /** The chapter of the shot, and the place of the shot in it. */
  chapter: number;
  at: number;
  shot: KeyedShot;
}

function find(original: Cinematic, key: string | undefined): Found | undefined {
  const cinematic = complete(original);
  const scenes = scenesOf(cinematic);
  for (const [chapter, { shots }] of scenes.entries()) {
    const at = shots.findIndex((shot) => shot.key === key);
    if (at >= 0) return { cinematic, scenes, chapter, at, shot: shots[at]! };
  }
  return undefined;
}

function newShot({ shots }: Cinematic): KeyedShot {
  const added = { id: '', start: 0, duration: SHORTEST_PICTURE, palette: NO_PICTURE };
  return keyed([...shots, added]).at(-1)!;
}

const untitled = (shots: KeyedShot[]): Scene => ({ title: '', start: 0, duration: 0, shots });

function startStory(original: Cinematic): Changed | undefined {
  if (original.shots.length > 0) return undefined;
  const added = newShot(original);
  const [first = untitled([])] = scenesOf(original);
  const started = inOrder(original, [{ ...first, shots: [added] }]);
  return { cinematic: complete(started), shot: added.key };
}

/** Adds a shot after another one. In an empty cinematic it gets the first chapter as well. */
export function addShot(original: Cinematic, after: string | undefined): Changed | undefined {
  const found = find(original, after);
  if (!found) return startStory(original);
  const added = newShot(found.cinematic);
  found.scenes[found.chapter]!.shots.splice(found.at + 1, 0, added);
  return { cinematic: inOrder(found.cinematic, found.scenes), shot: added.key };
}

/** Adds a chapter with one shot, after the chapter that a shot is in. */
export function addChapter(original: Cinematic, after: string | undefined): Changed | undefined {
  const found = find(original, after);
  if (!found) return startStory(original);
  const added = newShot(found.cinematic);
  found.scenes.splice(found.chapter + 1, 0, untitled([added]));
  return { cinematic: inOrder(found.cinematic, found.scenes), shot: added.key };
}

/** Begins a new chapter with this shot. The first shot of a chapter already does. */
export function splitChapter(original: Cinematic, key: string): Changed | undefined {
  const found = find(original, key);
  if (!found || found.at === 0) return undefined;
  const { scenes, chapter, at, cinematic } = found;
  scenes.splice(chapter + 1, 0, untitled(scenes[chapter]!.shots.splice(at)));
  return { cinematic: inOrder(cinematic, scenes), shot: key };
}

export const renameChapter = (cinematic: Cinematic, at: number, title: string): Cinematic => {
  const scenes = scenesOf(complete(cinematic));
  return inOrder(
    complete(cinematic),
    scenes.map((scene, index) => (index === at ? { ...scene, title } : scene)),
  );
};

/** Removes a chapter and keeps its shots: they join the one before it, or the next if it was the first. */
export function removeChapter(original: Cinematic, at: number): Changed | undefined {
  const cinematic = complete(original);
  const scenes = scenesOf(cinematic);
  const gone = scenes[at];
  const heir = scenes[at === 0 ? 1 : at - 1];
  if (!gone || !heir) return undefined;
  heir.shots = at === 0 ? [...gone.shots, ...heir.shots] : [...heir.shots, ...gone.shots];
  scenes.splice(at, 1);
  const where = heir.title ? `“${heir.title}”` : 'the chapter beside it';
  return {
    cinematic: inOrder(cinematic, scenes),
    shot: (gone.shots[0] ?? heir.shots[0])?.key ?? '',
    say: `${named(gone.title)} removed. Its shots are now in ${where}.`,
  };
}

/** Moves a chapter with its shots to right after another one, or to the very start. */
export function moveChapter(original: Cinematic, at: number, after: number | undefined): Cinematic | undefined {
  const cinematic = complete(original);
  const scenes = scenesOf(cinematic);
  const moved = scenes[at];
  const before = after === undefined ? undefined : scenes[after];
  if (!moved || moved === before || (after !== undefined && !before)) return undefined;
  scenes.splice(at, 1);
  scenes.splice(before ? scenes.indexOf(before) + 1 : 0, 0, moved);
  return inOrder(cinematic, scenes);
}

/** Changes the words of a shot. */
export function describeShot(
  original: Cinematic,
  key: string,
  words: { title?: string; note?: string; description?: string },
): Cinematic {
  const cinematic = complete(original);
  const shots = cinematic.shots.map((shot) => {
    if (shot.key !== key) return shot;
    const { title, note } = { ...shot, ...words };
    // Words that were all removed leave the shot as it was before there were any.
    const gone = { ...(!title && { title: undefined }), ...(!note && { note: undefined }) };
    return { ...shot, ...words, ...gone, ...(words.description === '' && { description: undefined }) };
  });
  return { ...cinematic, shots };
}

/** What moves with a shot, in the order in which it starts. */
export function belongings(original: Cinematic, key: string) {
  const { lines, effects, pauses = [] } = complete(original);
  const own = [
    ...lines.map((item) => ({ kind: 'line' as const, item, name: item.speaker, text: item.text })),
    ...effects.map((item) => ({ kind: 'effect' as const, item, name: 'Effect', text: item.name })),
    ...pauses.map((item) => ({ kind: 'pause' as const, item, name: 'No speech', text: item.text })),
  ];
  return own.filter(({ item }) => item.shot === key).sort((a, b) => a.item.start - b.item.start);
}

/** Removes a shot with everything that belongs to it. The last one has to stay. */
export function removeShot(original: Cinematic, key: string): Changed | undefined {
  const found = find(original, key);
  if (!found) return undefined;
  const { scenes, chapter, at, shot, cinematic } = found;
  const order = scenes.flatMap(({ shots }) => shots);
  const place = order.indexOf(shot);
  const next = order[place + 1] ?? order[place - 1];
  if (!next) return undefined;
  const count = belongings(cinematic, key).length;
  const scene = scenes[chapter]!;
  scene.shots.splice(at, 1);
  const sounds = count > 0 ? ` with its ${count === 1 ? 'sound' : `${count} sounds`}` : '';
  const emptied = scene.shots.length === 0 ? ` ${named(scene.title)} had no shots left and is gone.` : '';
  return {
    cinematic: inOrder(cinematic, scenes),
    shot: next.key,
    say: `Shot ${shot.id} removed${sounds}.${emptied}`,
  };
}

/** A place between shots: before the shot with this number in the chapter, or after its last one. */
export interface Place {
  chapter: number;
  at: number;
}

/** Moves a shot. The place is counted with the shot still standing where it was. */
export function moveShot(original: Cinematic, key: string, to: Place): Changed | undefined {
  const found = find(original, key);
  const target = found?.scenes[to.chapter];
  if (!found || !target) return undefined;
  const { scenes, chapter, at, shot, cinematic } = found;
  const same = chapter === to.chapter;
  if (same && (to.at === at || to.at === at + 1)) return undefined;
  const from = scenes[chapter]!;
  from.shots.splice(at, 1);
  target.shots.splice(same && to.at > at ? to.at - 1 : to.at, 0, shot);
  const emptied = from.shots.length === 0;
  return {
    cinematic: inOrder(cinematic, scenes),
    shot: key,
    say: emptied ? `${named(from.title)} had no shots left and is gone.` : undefined,
  };
}

/** Where a shot lands when it is let go over this moment: before or after the shot there, whichever is nearer. */
export function placeAt(scenes: readonly Scene[], time: number): Place | undefined {
  let chapter = scenes.findLastIndex(({ start, shots }) => shots.length > 0 && start <= time);
  if (chapter < 0) chapter = 0;
  const shots = scenes[chapter]?.shots;
  if (!shots) return undefined;
  const at = shots.findIndex(({ start, duration }) => time < start + duration / 2);
  return { chapter, at: at < 0 ? shots.length : at };
}

/** The moment on the timeline where this place is. */
export function timeOf(scenes: readonly Scene[], { chapter, at }: Place): number {
  const shots = scenes[chapter]?.shots ?? [];
  const last = shots.at(-1);
  return shots[at]?.start ?? (last ? last.start + last.duration : 0);
}

/**
 * Changes how long a shot is. Nothing in it is cut: a voice that is longer goes on over the next
 * shot. Only what would start after the shot has ended starts earlier, and goes back to its own
 * moment when there is room again.
 */
export function setLength(original: Cinematic, key: string, seconds: number): Changed | undefined {
  const found = find(original, key);
  if (!found || !Number.isFinite(seconds)) return undefined;
  const { scenes, shot, cinematic } = found;
  const duration = clamp(Math.round(seconds * 10) / 10, SHORTEST_SHOT, LONGEST_SHOT);
  if (duration === shot.duration) return undefined;
  const limit = latestStart(duration);

  const fit = <T extends InShot>(items: readonly T[]): T[] =>
    items.map((item) => {
      if (item.shot !== key) return item;
      const { offset, ...rest } = item;
      const now = round(item.start - shot.start);
      const wanted = offset ?? now;
      const place = Math.min(wanted, duration > shot.duration ? Math.max(now, limit) : limit);
      const fitted = { ...rest, start: round(shot.start + place) } as unknown as T;
      if (place < wanted) fitted.offset = wanted;
      return fitted;
    });

  for (const scene of scenes) {
    scene.shots = scene.shots.map((one) => (one.key === key ? { ...one, duration } : one));
  }
  const fitted = { ...cinematic, lines: fit(cinematic.lines), effects: fit(cinematic.effects) };
  if (cinematic.pauses) fitted.pauses = fit(cinematic.pauses);
  return { cinematic: inOrder(fitted, scenes), shot: key };
}

/** The lines that are heard together with another one, by their place in the list. */
export function overlapping(lines: readonly Line[]): Set<number> {
  const found = new Set<number>();
  const order = [...lines.keys()].sort((a, b) => lines[a]!.start - lines[b]!.start);
  /** The line that goes on for longest among those before. */
  let longest: number | undefined;
  for (const index of order) {
    const { start, duration } = lines[index]!;
    const end = longest === undefined ? 0 : lines[longest]!.start + lines[longest]!.duration;
    if (longest !== undefined && start < end - 0.05) found.add(longest).add(index);
    if (longest === undefined || start + duration > end) longest = index;
  }
  return found;
}
