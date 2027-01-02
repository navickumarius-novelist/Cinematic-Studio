/** The largest picture that is taken, in bytes. The browser and the saving service both hold to it. */
export const MAX_PICTURE = 14 * 1024 * 1024;
/** The same for a sound. */
export const MAX_SOUND = 30 * 1024 * 1024;

export type PictureType = 'image/jpeg' | 'image/png' | 'image/webp';

const startsWith = (bytes: Uint8Array, start: readonly number[], at = 0) =>
  start.every((value, index) => bytes[at + index] === value);
const letters = (text: string) => [...text].map((letter) => letter.charCodeAt(0));

/** How many bytes from the start of a file tell what it is. */
export const HEAD = 12;

/** What a file really is, from how it begins: its name and what it is called can say anything. */
export function pictureType(bytes: Uint8Array): PictureType | undefined {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x89, ...letters('PNG'), 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(bytes, letters('RIFF')) && startsWith(bytes, letters('WEBP'), 8)) return 'image/webp';
  return undefined;
}

export type SoundType = 'audio/mpeg' | 'audio/wav' | 'audio/mp4' | 'audio/ogg';

/** What a sound file calls its own kind, where the same kind of file can hold a film or a picture. */
const MP4_SOUND = ['M4A ', 'M4B ', 'mp41', 'mp42', 'isom', 'iso2', 'iso5', 'iso6', 'dash'];

/** The same for a sound. */
export function soundType(bytes: Uint8Array): SoundType | undefined {
  if (startsWith(bytes, letters('ID3'))) return 'audio/mpeg';
  // Without a title in front: the beginning of the first piece of an MP3, of any version.
  if (bytes[0] === 0xff && [0xfb, 0xfa, 0xf3, 0xf2, 0xe3, 0xe2].includes(bytes[1] ?? 0)) return 'audio/mpeg';
  if (startsWith(bytes, letters('RIFF')) && startsWith(bytes, letters('WAVE'), 8)) return 'audio/wav';
  if (startsWith(bytes, letters('OggS'))) return 'audio/ogg';
  if (startsWith(bytes, letters('ftyp'), 4) && MP4_SOUND.some((kind) => startsWith(bytes, letters(kind), 8))) {
    return 'audio/mp4';
  }
  return undefined;
}

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

export const fileAddress = (id: string) => `/api/files/${id}`;
