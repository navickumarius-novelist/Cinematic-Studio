/** The largest picture that is taken, in bytes. The browser and the saving service both hold to it. */
export const MAX_PICTURE = 14 * 1024 * 1024;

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

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

export const fileAddress = (id: string) => `/api/files/${id}`;
