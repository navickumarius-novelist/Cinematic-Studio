import { describe, expect, it } from 'vitest';

import { soundLength } from './soundLength';

const letters = (text: string) => [...text].map((letter) => letter.charCodeAt(0));
const le = (value: number, size = 4) => Array.from({ length: size }, (_, at) => Math.floor(value / 256 ** at) % 256);
const be = (value: number, size = 4) => le(value, size).reverse();
const join = (...parts: number[][]) => Uint8Array.from(parts.flat());
const zeros = (count: number) => new Array<number>(count).fill(0);

const wav = (said: number, held: number) =>
  join(
    [...letters('RIFF'), ...le(0), ...letters('WAVE')],
    [...letters('LIST'), ...le(3), 1, 2, 3, 0],
    [...letters('fmt '), ...le(16), ...le(1, 2), ...le(1, 2), ...le(8000), ...le(16_000), ...le(2, 2), ...le(16, 2)],
    [...letters('data'), ...le(said), ...zeros(held)],
  );

/** 128 thousand bits a second at 44100: 417 bytes, and 1152 samples. */
const frame = (inside: number[] = []) => [0xff, 0xfb, 0x90, 0x00, ...inside, ...zeros(413 - inside.length)];
const FRAME = 1152 / 44_100;

const box = (kind: string, content: number[]) => [...be(content.length + 8), ...letters(kind), ...content];
const ftyp = box('ftyp', [...letters('M4A '), ...zeros(4)]);
const page = (passed: number[], content: number[] = []) => [
  ...[...letters('OggS'), 0, 0, ...passed, ...zeros(12), 1, content.length],
  ...content,
];

describe('the length of a sound', () => {
  it('of a WAV, by what is really there', () => {
    expect(soundLength(wav(16_000, 16_000))).toBe(1);
    expect(soundLength(wav(0xffffffff, 8000))).toBe(0.5);
  });

  it('of an MP3, whatever stands before and between its pieces', () => {
    const title = [...letters('ID3'), 4, 0, 0, 0, 0, 1, 2, ...zeros(130)];
    const facts = frame([...zeros(32), ...letters('Info')]);
    expect(soundLength(join(title, frame(), frame(), frame()))).toBeCloseTo(3 * FRAME);
    expect(soundLength(join(facts, frame(), frame()))).toBeCloseTo(2 * FRAME);
    expect(soundLength(join(frame(), frame(), [1, 0xff, 0xfb, 3], frame(), frame()))).toBeGreaterThan(2.9 * FRAME);
    // Cut off in the middle of the last one.
    expect(soundLength(join(frame(), frame().slice(0, 200)))).toBeCloseTo(FRAME);
    // The later version: half the samples. 64 thousand bits at 22050 are 208 bytes.
    const later = [0xff, 0xf3, 0x80, 0x00, ...zeros(204)];
    expect(soundLength(join(later, later))).toBeCloseTo((2 * 576) / 22_050);
  });

  it('of an MP3 joined from several with their covers, and never only of its beginning', () => {
    // 100 thousand bytes, written with 7 bits in each.
    const cover = [...letters('ID3'), 4, 0, 0, 0, 6, 13, 32, ...zeros(100_000)];
    expect(soundLength(join(frame(), frame(), cover, frame(), frame()))).toBeCloseTo(4 * FRAME);
    expect(soundLength(join(frame(), frame(), zeros(300_000), frame(), frame()))).toBeUndefined();
    expect(soundLength(join(frame(), frame(), letters('APETAGEX'), zeros(300_000)))).toBeCloseTo(2 * FRAME);
  });

  it('of an M4A, also when its facts come last', () => {
    const facts = box('moov', box('mvhd', [...zeros(12), ...be(1000), ...be(2500), ...zeros(20)]));
    expect(soundLength(join(ftyp, box('mdat', zeros(50)), facts))).toBe(2.5);
    const long = box('moov', box('mvhd', [1, ...zeros(19), ...be(1000), ...be(4000, 8), ...zeros(20)]));
    expect(soundLength(join(ftyp, long))).toBe(4);
  });

  it('of an OGG, from its last page that tells', () => {
    const opus = [...letters('OpusHead'), 1, 2, ...le(480, 2), ...le(48_000), ...zeros(3)];
    const open = new Array<number>(8).fill(255);
    expect(soundLength(join(page(le(0, 8), opus), page(le(48_480, 8)), page(open)))).toBe(1);
    const vorbis = [1, ...letters('vorbis'), ...zeros(4), 2, ...le(44_100), ...zeros(14)];
    expect(soundLength(join(page(le(0, 8), vorbis), page(le(88_200, 8))))).toBe(2);
  });

  it('is unknown when the file is damaged or says nothing', () => {
    for (const bytes of [
      wav(0, 0),
      wav(100, 100).slice(0, 30),
      join(letters('ID3'), [4, 0, 0, 127, 127, 127, 127]),
      join([0xff, 0xfb], zeros(100)),
      join(ftyp),
      join(ftyp, be(3), letters('mdat'), zeros(40)),
      join(ftyp, box('moov', box('mvhd', zeros(50)))),
      join(page(le(0, 8), letters('Speex   '))),
      join(letters('nothing at all')),
    ]) {
      expect(soundLength(bytes)).toBeUndefined();
    }
  });
});
