import type { Cinematic } from './cinematic';
import { isId } from './files';

export const MAX_NAME = 200;
export const MAX_DESCRIPTION = 5000;
export const MAX_SPEAKER = 60;

type Check = (value: unknown) => boolean;

const text: Check = (value) => typeof value === 'string';
/** A day is far more than any cinematic, and little enough for a timeline to be drawn. */
export const MAX_SECONDS = 24 * 60 * 60;
const yesOrNo: Check = (value) => typeof value === 'boolean';
const optional =
  (check: Check): Check =>
  (value) =>
    value === undefined || check(value);
const seconds: Check = (value) => typeof value === 'number' && value >= 0 && value <= MAX_SECONDS;
const amount: Check = (value) => Number.isSafeInteger(value) && Number(value) >= 0;
const shape =
  (fields: Record<string, Check>): Check =>
  (value) =>
    typeof value === 'object' &&
    value !== null &&
    Object.entries(fields).every(([key, check]) => check((value as Record<string, unknown>)[key]));
const listOf =
  (check: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(check);
/** Colours end up in the page's styles, so only plain ones get through. */
const colour: Check = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

const span = { start: seconds, duration: seconds };
/** Older cinematics have neither of these. */
const inShot = { ...span, shot: optional(text), offset: optional(seconds) };
/** Neither of the two has a file before somebody uploads one. */
const named = { name: text, sound: optional(isId), from: optional(seconds) };
const voice = optional(shape({ sound: isId, speaker: text, text, from: optional(seconds) }));
/** Older cinematics do not say whether one goes on. */
const longSounds = listOf(shape({ ...span, ...named, continues: optional(yesOrNo) }));
/** Enough to draw any sound, and little enough for hundreds of them to be saved in one cinematic. */
export const MAX_PEAKS = 4000;
const peaks: Check = (value) => typeof value === 'string' && value.length <= MAX_PEAKS && /^[0-9a-z]*$/.test(value);

const cinematic = shape({
  name: (value) => typeof value === 'string' && value.trim() !== '' && value.length <= MAX_NAME,
  description: (value) => typeof value === 'string' && value.length <= MAX_DESCRIPTION,
  duration: seconds,
  chapters: listOf(shape({ ...span, title: text })),
  shots: listOf(
    shape({
      ...span,
      id: text,
      key: optional(text),
      title: optional(text),
      note: optional(text),
      palette: shape({ sky: colour, haze: colour, ground: colour }),
      description: optional(text),
      picture: optional(text),
    }),
  ),
  pictures: optional(
    listOf(
      shape({
        id: isId,
        // These become addresses.
        file: isId,
        small: optional(isId),
        name: text,
        size: amount,
        width: amount,
        height: amount,
        addedAt: amount,
        prompt: optional(text),
      }),
    ),
  ),
  sounds: optional(
    listOf(shape({ id: isId, file: isId, name: text, size: amount, duration: seconds, peaks, addedAt: amount })),
  ),
  lines: listOf(shape({ ...inShot, speaker: text, text, voice })),
  pauses: optional(listOf(shape({ ...inShot, text }))),
  music: longSounds,
  ambience: longSounds,
  effects: listOf(shape({ ...inShot, ...named })),
});

/** Guards what gets stored: a broken cinematic must never replace a good one. */
export const isCinematic = (value: unknown): value is Cinematic => cinematic(value);
