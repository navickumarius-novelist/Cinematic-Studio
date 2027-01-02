import { MAX_SECONDS } from './check';
import { soundType } from './files';

/** How long a sound is, from what its file says, for where it cannot be opened as in a browser. */

/** Whether these letters stand there. */
function says(bytes: Uint8Array, at: number, text: string): boolean {
  for (let nth = 0; nth < text.length; nth++) if (bytes[at + nth] !== text.charCodeAt(nth)) return false;
  return true;
}

/** More parts than any real file has. One made to have millions would keep the service busy. */
const MOST_PARTS = 2000;

function wavLength(bytes: Uint8Array, view: DataView): number | undefined {
  let perSecond = 0;
  for (let at = 12, part = 0; at + 8 <= bytes.length && part < MOST_PARTS; part++) {
    const size = view.getUint32(at + 4, true);
    if (says(bytes, at, 'fmt ')) perSecond = view.getUint32(at + 16, true);
    // A recorder that was still writing does not say how much there is.
    if (says(bytes, at, 'data')) return Math.min(size, bytes.length - at - 8) / perSecond;
    // Parts begin at even places.
    at += 8 + size + (size % 2);
  }
  return undefined;
}

/** In thousands of bits a second, for the first version of MP3 and for the later ones. */
const FIRST = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const LATER = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES = [44_100, 48_000, 32_000];

/** One piece of an MP3: its size in bytes and its length in seconds. */
function frameAt(bytes: Uint8Array, at: number): { size: number; length: number; first: boolean } | undefined {
  const kind = bytes[at + 1]!;
  const rates = bytes[at + 2]!;
  // The third layer only, which is what an MP3 is.
  if (bytes[at] !== 0xff || (kind & 0xe6) !== 0xe2) return undefined;
  const version = (kind >> 3) & 3;
  const first = version === 3;
  const bits = (first ? FIRST : LATER)[rates >> 4];
  const full = RATES[(rates >> 2) & 3];
  if (version === 1 || !bits || !full) return undefined;
  const rate = first ? full : version === 2 ? full / 2 : full / 4;
  const size = Math.floor(((first ? 144_000 : 72_000) * bits) / rate) + ((rates >> 1) & 1);
  return { size, length: (first ? 1152 : 576) / rate, first };
}

/** How much that is neither sound nor a title may stand in an MP3, in bytes. */
const MOST_STRANGE = 256 * 1024;

function mp3Length(bytes: Uint8Array): number | undefined {
  let length = 0;
  let strange = 0;
  let isLost = false;
  for (let at = 0; at < bytes.length; ) {
    // Titles and a cover, in front or in the middle where several files were joined.
    if (says(bytes, at, 'ID3')) {
      const [a = 0, b = 0, c = 0, d = 0] = bytes.subarray(at + 6, at + 10);
      at += 10 + a * 2 ** 21 + b * 2 ** 14 + c * 2 ** 7 + d;
      continue;
    }
    // Another kind of title, which stands at the end.
    if (says(bytes, at, 'APETAGEX')) break;
    const frame = frameAt(bytes, at);
    const next = frame && at + frame.size;
    // What only looks like a piece is not followed by another one.
    if (!frame || !next || next > bytes.length || (isLost && !frameAt(bytes, next))) {
      // A length that leaves out the rest would cut the sound without a word.
      if (++strange > MOST_STRANGE) return undefined;
      isLost = true;
      at++;
      continue;
    }
    // The first one can hold facts about the file instead of sound.
    const isMono = bytes[at + 3]! >> 6 === 3;
    const facts = at + 4 + (frame.first ? (isMono ? 17 : 32) : isMono ? 9 : 17);
    if (length > 0 || !(says(bytes, facts, 'Xing') || says(bytes, facts, 'Info'))) length += frame.length;
    at = next;
    isLost = false;
  }
  return length;
}

function mp4Length(bytes: Uint8Array, view: DataView): number | undefined {
  let end = bytes.length;
  for (let at = 0, part = 0; at + 32 <= end && part < MOST_PARTS; part++) {
    if (says(bytes, at + 4, 'mvhd')) {
      const long = bytes[at + 8] === 1;
      const ticks = long ? Number(view.getBigUint64(at + 32)) : view.getUint32(at + 24);
      return ticks / view.getUint32(at + (long ? 28 : 20));
    }
    let size = view.getUint32(at);
    if (size === 1) size = Number(view.getBigUint64(at + 8));
    if (size === 0) size = end - at;
    if (size < 8) return undefined;
    if (says(bytes, at + 4, 'moov')) {
      // Look inside.
      end = Math.min(end, at + size);
      at += 8;
    } else at += size;
  }
  return undefined;
}

/** A page is at most 64 KB long, so the last one that tells is not far from the end. In bytes. */
const LAST_PAGES = 256 * 1024;

function oggLength(bytes: Uint8Array, view: DataView): number | undefined {
  const start = 27 + (bytes[26] ?? 0);
  const isOpus = says(bytes, start, 'OpusHead');
  if (!isOpus && !says(bytes, start + 1, 'vorbis')) return undefined;
  const rate = isOpus ? 48_000 : view.getUint32(start + 12, true);
  const before = isOpus ? view.getUint16(start + 10, true) : 0;
  // Each page tells how much there was up to its end, or less than nothing when none ends on it.
  for (let at = bytes.length - 14; at > Math.max(0, bytes.length - LAST_PAGES); at--) {
    if (!says(bytes, at, 'OggS')) continue;
    const high = view.getInt32(at + 10, true);
    if (high >= 0) return (high * 2 ** 32 + view.getUint32(at + 6, true) - before) / rate;
  }
  return undefined;
}

/** In seconds. Undefined when the file does not say, and is damaged or of an unusual kind. */
export function soundLength(bytes: Uint8Array): number | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const type = soundType(bytes);
  try {
    const length =
      type === 'audio/wav'
        ? wavLength(bytes, view)
        : type === 'audio/mpeg'
          ? mp3Length(bytes)
          : type === 'audio/mp4'
            ? mp4Length(bytes, view)
            : type && oggLength(bytes, view);
    return length && length > 0 && length <= MAX_SECONDS ? length : undefined;
  } catch {
    // It ends too early.
    return undefined;
  }
}
