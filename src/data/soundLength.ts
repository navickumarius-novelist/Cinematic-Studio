import { MAX_SECONDS } from './check';
import { soundType } from './files';

/** How long a sound is, from what its file says, for where it cannot be opened as in a browser. */

const textAt = (bytes: Uint8Array, at: number, length = 4) => String.fromCharCode(...bytes.subarray(at, at + length));

function wavLength(bytes: Uint8Array, view: DataView): number | undefined {
  let perSecond = 0;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const size = view.getUint32(at + 4, true);
    const kind = textAt(bytes, at);
    if (kind === 'fmt ') perSecond = view.getUint32(at + 16, true);
    // A recorder that was still writing does not say how much there is.
    if (kind === 'data') return Math.min(size, bytes.length - at - 8) / perSecond;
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
function frameAt(bytes: Uint8Array, at: number): { size: number; length: number; mono: boolean; first: boolean } | undefined {
  const [sync = 0, kind = 0, rates = 0, channels = 0] = bytes.subarray(at, at + 4);
  // The third layer only, which is what an MP3 is.
  if (sync !== 0xff || (kind & 0xe6) !== 0xe2) return undefined;
  const version = (kind >> 3) & 3;
  const first = version === 3;
  const bits = (first ? FIRST : LATER)[rates >> 4];
  const full = RATES[(rates >> 2) & 3];
  if (version === 1 || !bits || !full) return undefined;
  const rate = first ? full : version === 2 ? full / 2 : full / 4;
  const size = Math.floor(((first ? 144_000 : 72_000) * bits) / rate) + ((rates >> 1) & 1);
  return { size, length: (first ? 1152 : 576) / rate, mono: channels >> 6 === 3, first };
}

/** How far to look for the next piece when something else stands in between, in bytes. */
const FAR = 64 * 1024;

function mp3Length(bytes: Uint8Array): number | undefined {
  let at = 0;
  // Titles and a cover can stand in front.
  while (textAt(bytes, at, 3) === 'ID3') {
    const [a = 0, b = 0, c = 0, d = 0] = bytes.subarray(at + 6, at + 10);
    at += 10 + a * 2 ** 21 + b * 2 ** 14 + c * 2 ** 7 + d;
  }
  let length = 0;
  let lost = 0;
  while (at < bytes.length && lost < FAR) {
    const frame = frameAt(bytes, at);
    // What only looks like a piece is not followed by another one.
    const next = frame && at + frame.size;
    if (!frame || !next || next > bytes.length || (lost > 0 && !frameAt(bytes, next))) {
      at++;
      lost++;
      continue;
    }
    // The first one can hold facts about the file instead of sound.
    const facts = at + 4 + (frame.first ? (frame.mono ? 17 : 32) : frame.mono ? 9 : 17);
    if (length > 0 || !['Xing', 'Info'].includes(textAt(bytes, facts))) length += frame.length;
    at = next;
    lost = 0;
  }
  return length;
}

function mp4Length(bytes: Uint8Array, view: DataView): number | undefined {
  let end = bytes.length;
  for (let at = 0; at + 32 <= end; ) {
    const kind = textAt(bytes, at + 4);
    if (kind === 'mvhd') {
      const long = bytes[at + 8] === 1;
      const ticks = long ? Number(view.getBigUint64(at + 32)) : view.getUint32(at + 24);
      return ticks / view.getUint32(at + (long ? 28 : 20));
    }
    let size = view.getUint32(at);
    if (size === 1) size = Number(view.getBigUint64(at + 8));
    if (size === 0) size = end - at;
    if (size < 8) return undefined;
    if (kind === 'moov') {
      // Look inside.
      end = Math.min(end, at + size);
      at += 8;
    } else at += size;
  }
  return undefined;
}

function oggLength(bytes: Uint8Array, view: DataView): number | undefined {
  const start = 27 + (bytes[26] ?? 0);
  const isOpus = textAt(bytes, start, 8) === 'OpusHead';
  if (!isOpus && textAt(bytes, start + 1, 6) !== 'vorbis') return undefined;
  const rate = isOpus ? 48_000 : view.getUint32(start + 12, true);
  const before = isOpus ? view.getUint16(start + 10, true) : 0;
  // Each page tells how much there was up to its end, or nothing when none ends on it.
  for (let at = bytes.length - 14; at > 0; at--) {
    if (bytes[at] !== 0x4f || textAt(bytes, at) !== 'OggS') continue;
    const passed = view.getBigInt64(at + 6, true);
    if (passed >= 0n) return (Number(passed) - before) / rate;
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
