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

/** How wide and high a picture is, from its first part. Undefined when it does not say so, and is damaged. */
export function pictureSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  const type = pictureType(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const found = (width: number, height: number) => (width > 0 && height > 0 ? { width, height } : undefined);
  try {
    if (type === 'image/png') return found(view.getUint32(16), view.getUint32(20));
    if (type === 'image/webp') {
      if (startsWith(bytes, letters('VP8X'), 12)) {
        const three = (at: number) => view.getUint16(at, true) + (view.getUint8(at + 2) << 16) + 1;
        return found(three(24), three(27));
      }
      if (startsWith(bytes, letters('VP8L'), 12)) {
        const bits = view.getUint32(21, true);
        return found((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
      }
      if (startsWith(bytes, letters('VP8 '), 12)) {
        return found(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
      }
    }
    if (type === 'image/jpeg') {
      for (let at = 2; view.getUint8(at) === 0xff; ) {
        const kind = view.getUint8(at + 1);
        // Any number of these can stand before a part.
        if (kind === 0xff) {
          at++;
          continue;
        }
        // The parts that hold the size. The three left out are tables.
        if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) {
          return found(view.getUint16(at + 7), view.getUint16(at + 5));
        }
        at += 2 + view.getUint16(at + 2);
      }
    }
  } catch {
    // It ends too early.
  }
  return undefined;
}

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

export const fileAddress = (id: string) => `/api/files/${id}`;
