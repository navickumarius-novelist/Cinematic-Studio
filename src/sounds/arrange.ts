import { SLACK, complete, latestStart, round } from '../data/belonging';
import type { Cinematic, Line, LongSound, SoundClip } from '../data/cinematic';
import { settled } from '../editor/shots';
import { clamp } from '../lib/time';
import { SHORTEST_SOUND } from '../script/board';
import type { LongKind } from '../script/script';
import { LISTS, type SoundKind, type Target, byStart, clipsOf, fromOf, soundOf, targetAt } from './sounds';

/**
 * The rules of placing sounds on the timeline. Each takes a cinematic and one of its sounds, and
 * gives the changed cinematic with the sound to go on with. Undefined means that it cannot be done,
 * or that nothing would change.
 *
 * Lines and effects can lie over each other. Music and ambience have one track each, where a sound
 * plays at most until the next one begins.
 */
export interface Arranged {
  cinematic: Cinematic;
  target: Target;
}

/** What a drag asks for: another start of the whole sound, or another place of one of its edges. */
export type Edge = 'start' | 'end';
export interface Drag {
  edge?: Edge;
  time: number;
  /** The moment it caught on, see `snap`. Then `time` is meant exactly, and not in steps of a tenth. */
  at?: number;
}

/** In seconds. Shorter ones could hardly be taken hold of. Music and ambience need more, as in the script. */
const SHORTEST = 0.3;
const shortestOf = (kind: SoundKind) => (kind === 'line' || kind === 'effect' ? SHORTEST : SHORTEST_SOUND);

const tenths = (seconds: number) => Math.round(seconds * 10) / 10;

/** A sound as it is heard. Of music and ambience, `rows` are the places in the script where it goes on. */
interface Piece {
  clip: Line | SoundClip;
  start: number;
  end: number;
  from: number;
  rows: LongSound[];
}

const isTrack = (kind: SoundKind): kind is LongKind => kind === 'music' || kind === 'ambience';

function piecesOf(cinematic: Cinematic, kind: SoundKind): { pieces: Piece[]; places: number[] } {
  const pieces: Piece[] = [];
  /** Where each begins in its list. */
  const places: number[] = [];
  for (const [at, clip] of clipsOf(cinematic, kind).entries()) {
    const end = round(clip.start + clip.duration);
    const last = pieces.at(-1);
    if (last && !('speaker' in clip) && (clip as LongSound).continues) {
      last.rows.push(clip);
      last.end = end;
      continue;
    }
    pieces.push({ clip, start: clip.start, end, from: fromOf(clip), rows: [] });
    places.push(at);
  }
  return { pieces, places };
}

function find(cinematic: Cinematic, { kind, at }: Target) {
  const { pieces, places } = piecesOf(cinematic, kind);
  const index = places.findLastIndex((place) => place <= at);
  const own = pieces[index];
  return own && { own, others: pieces.filter((piece) => piece !== own) };
}

/** The clip of a piece, with its new times. One that starts elsewhere has to find its shot again. */
function clipOf({ clip, start, end, from }: Piece): Line | SoundClip {
  const changed = { ...clip, start, duration: round(end - start) };
  if (start !== clip.start && ('shot' in changed || 'offset' in changed)) {
    delete changed.shot;
    delete changed.offset;
  }
  if ('speaker' in changed) {
    if (changed.voice) changed.voice = withFrom(changed.voice, from);
    return changed;
  }
  return withFrom(changed, from);
}

function withFrom<T extends { from?: number }>(item: T, from: number): T {
  const changed = { ...item };
  if (from > 0) changed.from = from;
  else delete changed.from;
  return changed;
}

/** Writes all pieces back, and finds `own` among them. */
function arrange(cinematic: Cinematic, kind: SoundKind, pieces: Piece[], own: Piece): Arranged {
  const order = [...pieces].sort(byStart);
  const clips: (Line | SoundClip)[] = [];
  let at = 0;
  order.forEach((piece, index) => {
    if (piece === own) at = clips.length;
    if (!isTrack(kind)) return clips.push(clipOf(piece));
    const end = Math.min(piece.end, order[index + 1]?.start ?? Infinity);
    // It can only go on where it still plays.
    const rows = piece.rows.filter(({ start }) => start >= piece.start + SHORTEST_SOUND - SLACK && start < end - SLACK);
    clips.push(clipOf({ ...piece, end: rows[0]?.start ?? end }));
    rows.forEach((row, nth) => clips.push({ ...row, duration: round((rows[nth + 1]?.start ?? end) - row.start) }));
  });
  const placed = complete({ ...cinematic, [LISTS[kind]]: clips });
  // Only voices can make the cinematic longer or shorter.
  const next = kind === 'line' ? settled(placed) : placed;
  return { cinematic: next, target: targetAt(next, kind, at)! };
}

/** The latest moment at which something can start and still be heard. */
function latestIn(cinematic: Cinematic): number {
  const last = cinematic.shots.at(-1);
  return last ? round(last.start + latestStart(last.duration)) : 0;
}

/** The nearest start with enough distance to all others in the track. */
function nearestRoom(wanted: number, others: readonly Piece[], latest: number): number | undefined {
  const fits = (time: number) =>
    time >= 0 && time <= latest && others.every(({ start }) => Math.abs(start - time) >= SHORTEST_SOUND - SLACK);
  const beside = others.flatMap(({ start }) => [round(start - SHORTEST_SOUND), round(start + SHORTEST_SOUND)]);
  return [wanted, ...beside].filter(fits).sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0];
}

/** Lets a sound start at another moment. */
export function moveSound(cinematic: Cinematic, target: Target, time: number, exact = false): Arranged | undefined {
  const found = find(cinematic, target);
  if (!found) return undefined;
  const { own, others } = found;
  // What already starts later than it could be put is not pulled back.
  const latest = Math.max(latestIn(cinematic), own.start);
  const wanted = clamp(exact ? round(time) : tenths(time), 0, latest);
  const start = isTrack(target.kind) ? nearestRoom(wanted, others, latest) : wanted;
  if (start === undefined || start === own.start) return undefined;
  const moved = { ...own, start, end: round(own.end + start - own.start) };
  return arrange(cinematic, target.kind, [...others, moved], moved);
}

/**
 * Lets a sound start one small step earlier or later. `before` is how all was before the first of
 * several steps: what the sound only passed over on its way is then as it was.
 */
export function nudgeSound(target: Target, direction: -1 | 1, before: Arranged): Arranged | undefined {
  const { start } = target.item;
  const whole = direction > 0 ? Math.floor(start * 10 + 1e-6) + 1 : Math.ceil(start * 10 - 1e-6) - 1;
  return whole / 10 === before.target.item.start ? before : moveSound(before.cinematic, before.target, whole / 10);
}

/** Between which moments a sound can lie without reaching over the ones beside it. */
function roomOf(kind: SoundKind, own: Piece, others: readonly Piece[]): [number, number] {
  if (!isTrack(kind)) return [0, Infinity];
  const before = others
    .filter(({ start }) => start < own.start)
    .map(({ start, end }) => Math.min(own.start, Math.max(end, round(start + SHORTEST_SOUND))));
  const after = others.filter(({ start }) => start > own.start).map(({ start }) => start);
  return [Math.max(0, ...before), Math.min(Infinity, ...after)];
}

/** Hides a part of the sound at its start or end, or shows it again. The rest stays where it is heard. */
export function trimSound(cinematic: Cinematic, target: Target, edge: Edge, time: number, exact = false): Arranged | undefined {
  const found = find(cinematic, target);
  const sound = soundOf(cinematic, target.item);
  if (!found || !sound) return undefined;
  const { own, others } = found;
  // What plays on past the end of the cinematic is not seen there, and not cut by a pull outwards.
  if (edge === 'end' && time >= cinematic.duration && own.end > cinematic.duration) return undefined;
  const [earliest, latest] = roomOf(target.kind, own, others);
  const shortest = Math.min(shortestOf(target.kind), own.end - own.start);
  const changed = { ...own };
  if (edge === 'start') {
    const first = Math.max(earliest, round(own.start - own.from));
    // Some of the sound has to be left, also where the clip is longer than it.
    const heard = Math.min(own.end, round(own.start - own.from + sound.duration));
    changed.start = clamp(exact ? round(time) : tenths(time), first, Math.max(own.start, Math.min(round(heard - shortest), latestIn(cinematic))));
    changed.from = round(Math.max(0, own.from + changed.start - own.start));
  } else {
    const last = Math.min(latest, Math.max(own.end, round(own.start + sound.duration - own.from)));
    const wanted = exact ? round(time) : round(own.start + tenths(time - own.start));
    changed.end = clamp(wanted, round(own.start + shortest), last);
  }
  if (changed.start === own.start && changed.end === own.end) return undefined;
  return arrange(cinematic, target.kind, [...others, changed], changed);
}

export const dragSound = (cinematic: Cinematic, target: Target, { edge, time, at }: Drag) =>
  edge ? trimSound(cinematic, target, edge, time, at !== undefined) : moveSound(cinematic, target, time, at !== undefined);

/** Brings back all that was hidden, as far as there is room beside the next music or ambience. */
export function wholeSound(cinematic: Cinematic, target: Target): Arranged | undefined {
  const found = find(cinematic, target);
  const sound = soundOf(cinematic, target.item);
  if (!found || !sound) return undefined;
  const { own, others } = found;
  const [earliest, latest] = roomOf(target.kind, own, others);
  const start = Math.max(earliest, round(own.start - own.from));
  // Beside another one, the rest is still heard when it was before. Only at the very start it moves.
  const from = earliest > 0 ? round(own.from - (own.start - start)) : 0;
  const end = Math.min(latest, Math.max(own.end, round(start + sound.duration - from)));
  // Less than can be seen is not worth offering.
  const more = own.from > from + SLACK || end > own.end + 0.05;
  if (!more || end - start < own.end - own.start + SLACK) return undefined;
  const whole = { ...own, start, end, from };
  return arrange(cinematic, target.kind, [...others, whole], whole);
}

/** Cuts a sound in two at a moment. Together they sound as before. Goes on with the second one. */
export function splitSound(cinematic: Cinematic, target: Target, time: number): Arranged | undefined {
  const found = find(cinematic, target);
  const sound = soundOf(cinematic, target.item);
  if (target.kind === 'line' || !found || !sound) return undefined;
  const { own, others } = found;
  const at = tenths(time);
  const heard = Math.min(own.end, own.start + sound.duration - own.from);
  const shortest = shortestOf(target.kind) - SLACK;
  if (at - own.start < shortest || heard - at < shortest) return undefined;
  const first = { ...own, end: at };
  const second = { ...own, start: at, from: round(own.from + at - own.start) };
  return arrange(cinematic, target.kind, [...others, first, second], second);
}

/** Puts the same sound once more right behind it, or where there is room for it after that. */
export function duplicateSound(cinematic: Cinematic, target: Target): Arranged | undefined {
  const found = find(cinematic, target);
  if (target.kind === 'line' || !found) return undefined;
  const { own, others } = found;
  const latest = latestIn(cinematic);
  let start: number | undefined = Math.min(own.end, latest);
  if (isTrack(target.kind)) {
    const all = [own, ...others].sort(byStart);
    // Right behind this one, or behind one of those after it.
    start = all
      .slice(all.indexOf(own))
      .map((one) => Math.max(one.end, round(one.start + SHORTEST_SOUND)))
      .find((time, index) => {
        const next = all[all.indexOf(own) + index + 1];
        return time <= latest && (!next || next.start >= time + SHORTEST_SOUND - SLACK);
      });
  }
  if (start === undefined || start <= own.start) return undefined;
  const copy = { ...own, start, end: round(start + own.end - own.start), rows: [] };
  return arrange(cinematic, target.kind, [...others, own, copy], copy);
}
