import { type Cinematic, type InShot, type Line, type Shot, type Span, lastStarted } from './cinematic';

/** Times are kept in hundredths and compared with a little slack. */
export const SLACK = 0.005;
export const round = (seconds: number) => Math.round(seconds * 100) / 100;

/** A voice or effect starts at least this long before its shot ends, so that it can be heard. */
const BEFORE_END = 0.5;

/** The latest moment something can start in a shot of this length, counted from the shot's start. */
export const latestStart = (length: number) => round(Math.max(0, length - BEFORE_END));

export type KeyedShot = Shot & { key: string };

/** Gives every shot a key of its own. The same cinematic always gets the same keys. */
export function keyed(shots: readonly Shot[]): KeyedShot[] {
  const used = new Set<string>();
  let last = Math.max(0, ...shots.map(({ key }) => Number(key)).filter(Number.isSafeInteger));
  return shots.map((shot) => {
    const key = shot.key && !used.has(shot.key) ? shot.key : String(++last);
    used.add(key);
    return shot.key === key ? (shot as KeyedShot) : { ...shot, key };
  });
}

const covers = ({ start, duration }: Span, time: number) => time >= start && time < round(start + duration);

/**
 * The shot something belongs to: the one it names, as long as it starts there. An older copy of the
 * studio moves things without changing the name, and then the time is right and the name is not.
 */
function ownerOf(shots: readonly KeyedShot[], { shot, start }: InShot): KeyedShot | undefined {
  const named = shots.find(({ key }) => key === shot);
  return named && covers(named, start) ? named : (lastStarted(shots, start) ?? shots[0]);
}

/** Forgets the sounds that nothing plays any more. Otherwise every one that was ever replaced would be saved for good. */
export function withoutUnused(cinematic: Cinematic): Cinematic {
  const { sounds, lines, music, ambience, effects } = cinematic;
  if (!sounds) return cinematic;
  const used = new Set<string | undefined>([
    ...lines.map(({ voice }) => voice?.sound),
    ...[music, ambience, effects].flatMap((clips) => clips.map(({ sound }) => sound)),
  ]);
  const kept = sounds.filter(({ id }) => used.has(id));
  const result = { ...cinematic, sounds: kept };
  if (kept.length === 0) delete (result as Cinematic).sounds;
  return result;
}

/**
 * The cinematic with everything that later versions of the studio save: each shot has a key, and
 * each line, silence and effect names its shot. Cinematics saved earlier get it with their first
 * change, never just from being opened.
 */
export function complete(cinematic: Cinematic): Cinematic {
  const shots = keyed(cinematic.shots);
  const settle = <T extends InShot>(items: readonly T[]): T[] =>
    items.map((item) => {
      const owner = ownerOf(shots, item);
      if (!owner) return item;
      const settled = { ...item, shot: owner.key };
      const { offset } = item;
      if (offset !== undefined) {
        const place = owner.start + Math.min(offset, latestStart(owner.duration));
        // Moved, or its shot changed, by something that knows nothing about the offset.
        const stale = item.shot !== owner.key || offset <= item.start - owner.start + SLACK;
        if (stale || Math.abs(place - item.start) > SLACK) delete settled.offset;
      }
      return settled;
    });
  const result: Cinematic = {
    ...cinematic,
    shots,
    lines: settle(cinematic.lines),
    effects: settle(cinematic.effects),
  };
  if (cinematic.pauses) result.pauses = settle(cinematic.pauses);
  return withoutUnused(result);
}

/**
 * An older copy of the studio gives music that starts after the last shot a length below zero, and
 * that can never be saved. How long it was is lost by then, so it gets the shortest length.
 */
export function mended(cinematic: Cinematic): Cinematic {
  const mend = <T extends Span>(clips: readonly T[]): T[] =>
    clips.map((clip) => (clip.duration < 0 ? { ...clip, duration: BEFORE_END } : clip));
  return { ...cinematic, music: mend(cinematic.music), ambience: mend(cinematic.ambience) };
}

/** Whether the shots were saved by a version of the studio that gives them keys. */
export const isComplete = ({ shots }: Cinematic) => shots.every(({ key }) => key !== undefined);

/** The last picture stays until the last voice has ended, however short its shot is. */
export const lengthWith = (shotsEnd: number, lines: readonly Line[]) =>
  round(Math.max(shotsEnd, ...lines.map(({ start, duration }) => start + duration)));
