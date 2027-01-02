import { type KeyedShot, complete, keyed } from '../data/belonging';
import { type Cinematic, type Picture, type Shot, isNotMade } from '../data/cinematic';
import type { SoundGoal } from '../sounds/sounds';

/** The rules of pictures. Each that changes something takes a cinematic and gives the changed one. */

/** The picture of a shot. */
export const pictureOf = (pictures: readonly Picture[] | undefined, { picture }: Pick<Shot, 'picture'>) =>
  picture === undefined ? undefined : pictures?.find(({ id }) => id === picture);

/** Whether a shot still waits for its picture. Those of the sample are drawn. */
export const isEmpty = (pictures: readonly Picture[] | undefined, shot: Shot) =>
  isNotMade(shot.palette) && !pictureOf(pictures, shot);

/** The shots that show a picture, in order. */
export const shotsWith = (shots: readonly Shot[], id: string): KeyedShot[] =>
  keyed(shots).filter(({ picture }) => picture === id);

/** Puts a picture into a shot instead of the one it has, or takes that one out. */
export function putInShot(original: Cinematic, key: string, id: string | undefined): Cinematic {
  const cinematic = complete(original);
  const shots = cinematic.shots.map((shot) => {
    if (shot.key !== key) return shot;
    const changed = { ...shot, picture: id };
    if (id === undefined) delete changed.picture;
    return changed;
  });
  return { ...cinematic, shots };
}

export interface Goal {
  /** The `key` of the shot that a new picture is for. */
  shot?: string;
  /** The `id` of the picture that shot had then. */
  was?: string;
  /** The `id` of the picture that it takes the place of. */
  replaces?: string;
  /** The prompt that one had then. Words written since are about the new one. */
  prompt?: string;
  /** The file is a sound, and this is what it is for. */
  sound?: SoundGoal;
  /** It is added also when the same file is here already, as another picture with its own name. */
  again?: boolean;
}

/**
 * Brings in a picture that was just stored. When the shot or the picture it was meant for is gone
 * by then, or the shot was given another picture meanwhile, it is only added.
 */
export function bringIn(cinematic: Cinematic, added: Picture, { shot, was, replaces, prompt, again }: Goal): Cinematic {
  const { pictures = [] } = cinematic;
  const old = replaces === undefined ? undefined : pictures.find(({ id }) => id === replaces);
  if (old) {
    // The old prompt did not make this one.
    const written = old.prompt !== undefined && old.prompt !== prompt && { prompt: old.prompt };
    const now: Picture = { ...added, id: old.id, ...written };
    return { ...cinematic, pictures: pictures.map((one) => (one === old ? now : one)) };
  }
  // The same file is here already, so that picture is used and not added a second time.
  const same = again ? undefined : pictures.find(({ file }) => file === added.file);
  const result = same ? cinematic : { ...cinematic, pictures: [...pictures, added] };
  const waits = keyed(cinematic.shots).some(({ key, picture }) => key === shot && picture === was);
  return shot !== undefined && waits ? putInShot(result, shot, (same ?? added).id) : result;
}

/** The shots that show any of these pictures, in order. */
export const shotsWithAny = (shots: readonly Shot[], ids: readonly string[]): KeyedShot[] =>
  keyed(shots).filter(({ picture }) => picture !== undefined && ids.includes(picture));

/** Removes pictures, also from the shots that show them. */
export function removePictures(original: Cinematic, ids: readonly string[]): Cinematic {
  const cinematic = shotsWithAny(original.shots, ids).reduce(
    (now, { key }) => putInShot(now, key, undefined),
    original,
  );
  return { ...cinematic, pictures: cinematic.pictures?.filter((one) => !ids.includes(one.id)) };
}

/** Long enough for any prompt, so that what is pasted is not cut. */
export const MAX_PROMPT = 10_000;

export const setPrompt = (cinematic: Cinematic, id: string, prompt: string): Cinematic => ({
  ...cinematic,
  pictures: cinematic.pictures?.map((one) => {
    if (one.id !== id) return one;
    const changed: Picture = { ...one, prompt };
    if (!prompt) delete changed.prompt;
    return changed;
  }),
});

/** The next shot without a picture after this moment, or else the first one. */
export function nextEmpty({ shots, pictures }: Cinematic, time: number): Shot | undefined {
  const empty = shots.filter((shot) => isEmpty(pictures, shot));
  return empty.find(({ start }) => start > time) ?? empty[0];
}
