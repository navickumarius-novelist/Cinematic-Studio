import { SLACK, complete, latestStart, round } from '../data/belonging';
import { type Cinematic, type Line, type Sound, type SoundClip, lastStarted, nameSounds, soundPieces } from '../data/cinematic';
import { addShot } from '../editor/shots';
import { SHORTEST_SOUND } from '../script/board';
import { setVoice } from '../script/edit';
import { type LongKind, isLong, listEntries, toScript } from '../script/script';

/** The rules of sounds. Each that changes something takes a cinematic and gives the changed one. */

export type FileKind = LongKind | 'effect';
export type SoundKind = 'line' | FileKind;

const LISTS = { line: 'lines', music: 'music', ambience: 'ambience', effect: 'effects' } as const;
export const clipsOf = (cinematic: Cinematic, kind: SoundKind): readonly (Line | SoundClip)[] => cinematic[LISTS[kind]];

/** The `id` of the sound that a clip plays. */
const soundIdOf = (clip: Line | SoundClip) => ('speaker' in clip ? clip.voice?.sound : clip.sound);
export const soundOf = ({ sounds }: Pick<Cinematic, 'sounds'>, clip: Line | SoundClip): Sound | undefined => {
  const id = soundIdOf(clip);
  return id === undefined ? undefined : sounds?.find((one) => one.id === id);
};

/**
 * One line, effect, or piece of music or ambience: its place in its list, and what it was there. It
 * has no name of its own, so it has to be looked for after every change, see `follow`.
 */
export interface Target {
  kind: SoundKind;
  at: number;
  item: Line | SoundClip;
  /** How many there were in all, how many with the same words, and the how many-th of those this was. */
  total: number;
  same: number;
  nth: number;
}

const wordsOf = (clip: Line | SoundClip) => ('speaker' in clip ? `${clip.speaker}\n${clip.text}` : clip.name);

export function targetAt(cinematic: Cinematic, kind: SoundKind, at: number): Target | undefined {
  const clips = clipsOf(cinematic, kind);
  const item = clips[at];
  if (!item) return undefined;
  const same = clips.filter((one) => wordsOf(one) === wordsOf(item));
  return { kind, at, item, total: clips.length, same: same.length, nth: same.indexOf(item) };
}

/**
 * Finds the same one in a cinematic that has changed a little: others were added, removed or moved,
 * or its words were changed. Undefined when it is gone.
 */
export function follow(target: Target, cinematic: Cinematic): Target | undefined {
  const clips = clipsOf(cinematic, target.kind);
  if (clips[target.at] === target.item) return target;
  const same = clips.filter((one) => wordsOf(one) === wordsOf(target.item));
  const far = (one: Line | SoundClip) => Math.abs(one.start - target.item.start);
  let found: Line | SoundClip | undefined;
  if (same.length === target.same) found = same[target.nth];
  // As many as before, so none is gone and it is the words that changed.
  else if (clips.length === target.total) found = clips[target.at];
  // Another one with the same words was added.
  else if (same.length > target.same) found = [...same].sort((a, b) => far(a) - far(b))[0];
  return found && targetAt(cinematic, target.kind, clips.indexOf(found));
}

/** The place in `listEntries` of the script, for changing it with the rules there. */
export function entryOf(cinematic: Cinematic, { kind, at }: Pick<Target, 'kind' | 'at'>): number {
  // What starts together stays in the order of its list.
  const order = [...clipsOf(cinematic, kind).entries()].sort(([, a], [, b]) => a.start - b.start);
  const nth = order.findIndex(([index]) => index === at);
  let passed = 0;
  return listEntries(toScript(cinematic)).findIndex((entry) => entry.kind === kind && passed++ === nth);
}

/** The clip that stands at this place of `listEntries`. */
export function targetOfEntry(cinematic: Cinematic, entry: number): Target | undefined {
  const { kind, item } = listEntries(toScript(cinematic))[entry] ?? {};
  if (kind !== 'line' && kind !== 'music' && kind !== 'ambience' && kind !== 'effect') return undefined;
  return targetAt(cinematic, kind, clipsOf(cinematic, kind).indexOf(item as Line | SoundClip));
}

/** Everything that lies from `start` on and plays on behind it: music that goes on is one piece. */
const pieceAt = (cinematic: Cinematic, kind: LongKind, at: number) =>
  soundPieces(cinematic[kind]).findLast((piece) => piece.at <= at);

/** How long a clip is as it is heard. */
export const lengthOf = (cinematic: Cinematic, { kind, at, item }: Target) =>
  (isLong({ kind }) ? pieceAt(cinematic, kind as LongKind, at)?.duration : undefined) ?? item.duration;

/** Where a new sound goes: a moment in a shot, which can move while the file is on its way. */
export interface Spot {
  kind: FileKind;
  /** The `key` of the shot, and how far into it. */
  shot: string | undefined;
  offset: number;
}

/** What an uploaded file is for. */
export type SoundGoal = { on: Target } | { add: Spot };

export const sameGoal = (a: SoundGoal, b: SoundGoal) =>
  'on' in a && 'on' in b && a.on.kind === b.on.kind && a.on.at === b.on.at;

const timeOfSpot = (cinematic: Cinematic, { shot, offset }: Spot) => {
  const { shots } = complete(cinematic);
  const own = shots.find(({ key }) => key === shot) ?? shots.at(-1);
  // At the very end, it is still in the last shot.
  return own ? round(own.start + Math.min(offset, latestStart(own.duration))) : 0;
};

/**
 * What picking a file for the playhead would do: fill the cue that stands there without one, or add
 * a clip. Undefined when music begins there already, as there is room for only one.
 */
export function goalAt(cinematic: Cinematic, kind: FileKind, time: number): SoundGoal | undefined {
  const clips = clipsOf(cinematic, kind);
  const waits = clips.findIndex(
    (clip) => !soundIdOf(clip) && !('continues' in clip && clip.continues) && time >= clip.start - SLACK && time < clip.start + clip.duration,
  );
  if (waits >= 0) return { on: targetAt(cinematic, kind, waits)! };
  const shot = lastStarted(complete(cinematic).shots, time);
  const spot = { kind, shot: shot?.key, offset: round(time - (shot?.start ?? 0)) };
  return hasRoom(cinematic, kind, timeOfSpot(cinematic, spot)) ? { add: spot } : undefined;
}

const hasRoom = (cinematic: Cinematic, kind: FileKind, time: number) =>
  kind === 'effect' || cinematic[kind].every(({ start }) => Math.abs(start - time) >= SHORTEST_SOUND - SLACK);

/** "Harbour theme.mp3" → "Harbour theme" */
export const nameOfFile = (name: string) => name.replace(/\.[^.]+$/, '') || name;

const byStart = (a: { start: number }, b: { start: number }) => a.start - b.start;

/** Puts in an arrived sound. Undefined when there is no place for it any more. */
export function bringInSound(original: Cinematic, arrived: Sound, goal: SoundGoal): Cinematic | undefined {
  const known = original.sounds?.find(({ file, name }) => file === arrived.file && name === arrived.name);
  const sound = known ?? arrived;
  const cinematic = known ? original : { ...original, sounds: [...(original.sounds ?? []), sound] };
  // Times are kept in hundredths, and a sound with no length could not be seen or chosen.
  const length = Math.max(0.1, round(sound.duration));
  return 'on' in goal ? putOn(cinematic, goal.on, sound, length) : addClip(cinematic, goal.add, sound, length);
}

/** A name that only came from the file before goes with it. One that somebody gave stays. */
const renamed = (cinematic: Cinematic, clip: SoundClip, { name }: Sound) => {
  const before = soundOf(cinematic, clip);
  return before && clip.name === nameOfFile(before.name) ? nameOfFile(name) : clip.name;
};

function putOn(cinematic: Cinematic, before: Target, arrived: Sound, length: number): Cinematic | undefined {
  const sound = arrived.id;
  const target = follow(before, cinematic);
  if (!target) return undefined;
  const { kind, at } = target;
  if (kind === 'line') return setVoice(cinematic, entryOf(cinematic, target), sound, length)?.cinematic;
  if (kind === 'effect') {
    const effects = cinematic.effects.map((clip, index) => 
      index === at ? { ...clip, name: renamed(cinematic, clip, arrived), sound, duration: length } : clip,
    );
    return complete({ ...cinematic, effects });
  }
  const track = cinematic[kind].map((clip) => ({ ...clip }));
  const clip = track[at]!;
  clip.name = renamed(cinematic, clip, arrived);
  clip.sound = sound;
  const next = track[at + 1];
  if (!next?.continues) {
    // As in the script, it plays to the end of its chapter, or until the next one begins.
    const chapter = lastStarted(cinematic.chapters, clip.start);
    const end = Math.max(clip.start + clip.duration, chapter ? chapter.start + chapter.duration : 0);
    clip.duration = Math.min(length, round(Math.min(end, next?.start ?? end) - clip.start));
  }
  return complete({ ...cinematic, [kind]: nameSounds(track) });
}

function addClip(original: Cinematic, spot: Spot, { id: sound, name }: Sound, length: number): Cinematic | undefined {
  // A sound needs a shot, as everything in the script stands under one.
  const cinematic = original.shots.length > 0 ? original : (addShot(original, undefined)?.cinematic ?? original);
  const { kind } = spot;
  const start = timeOfSpot(cinematic, spot);
  if (!hasRoom(cinematic, kind, start)) return undefined;
  const added = { name: nameOfFile(name), sound, start, duration: length };
  if (kind === 'effect') {
    return complete({ ...cinematic, effects: [...cinematic.effects, added].sort(byStart) });
  }
  const track = cinematic[kind].map((clip) => ({ ...clip }));
  const before = track.findLast((clip) => clip.start < start);
  const next = track.find((clip) => clip.start > start);
  // There is one track, so each plays until the next one begins. What went on over this moment goes on with the new one.
  if (before) before.duration = Math.min(before.duration, round(start - before.start));
  const room = next ? round(next.start - start) : Infinity;
  const clip = { ...added, duration: next?.continues ? room : Math.min(length, room) };
  return complete({ ...cinematic, [kind]: nameSounds([...track, clip].sort(byStart)) });
}

/** Takes the voice from a line, which stays, or removes any other sound whole. */
export function removeSound(cinematic: Cinematic, { kind, at }: Target): Cinematic {
  if (kind === 'line') {
    const lines = cinematic.lines.map((line, index) => {
      if (index !== at) return line;
      const silent = { ...line };
      delete silent.voice;
      return silent;
    });
    return complete({ ...cinematic, lines });
  }
  if (kind === 'effect') {
    return complete({ ...cinematic, effects: cinematic.effects.filter((_, index) => index !== at) });
  }
  const track = cinematic[kind];
  const after = track.findIndex(({ continues }, index) => index > at && !continues);
  return complete({ ...cinematic, [kind]: [...track.slice(0, at), ...(after < 0 ? [] : track.slice(after))] });
}

/** Something to be heard at a moment of the cinematic. */
export interface Cue {
  /** The same for the same thing, so that a change to something else does not interrupt it. */
  key: string;
  file: string;
  start: number;
  duration: number;
}

/** All that is heard, and when. Nothing is heard after the cinematic has ended, or its own file. */
export function cuesOf(cinematic: Cinematic): Cue[] {
  const { lines, music, ambience, effects, duration } = cinematic;
  const cues: Cue[] = [];
  const counted = new Map<string, number>();
  for (const clip of [...lines, ...soundPieces(music), ...soundPieces(ambience), ...effects]) {
    const sound = soundOf(cinematic, clip);
    if (!sound || clip.start >= duration) continue;
    const length = Math.min(clip.duration, sound.duration, duration - clip.start);
    const name = `${sound.file} ${clip.start} ${round(length)}`;
    const nth = counted.get(name) ?? 0;
    counted.set(name, nth + 1);
    cues.push({ key: `${name} ${nth}`, file: sound.file, start: clip.start, duration: length });
  }
  return cues;
}
