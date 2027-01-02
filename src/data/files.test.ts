import { describe, expect, it } from 'vitest';

import { pictureSize } from './files';

const letters = (text: string) => [...text].map((letter) => letter.charCodeAt(0));
const bytes = (...parts: number[]) => new Uint8Array(parts);
const webp = (kind: string, ...rest: number[]) => bytes(...letters('RIFF'), 0, 0, 0, 0, ...letters('WEBP'), ...letters(kind), 0, 0, 0, 0, ...rest);

describe('the size of a picture', () => {
  it('is read from each type', () => {
    const png = bytes(0x89, ...letters('PNG'), 13, 10, 26, 10, 0, 0, 0, 13, ...letters('IHDR'), 0, 0, 6, 0, 0, 0, 4, 0);
    expect(pictureSize(png)).toEqual({ width: 1536, height: 1024 });
    // Another part comes first, then a table that only looks like the one with the size.
    const jpeg = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc4, 0, 3, 9, 0xff, 0xff, 0xc2, 0, 11, 8, 4, 0, 6, 0);
    expect(pictureSize(jpeg)).toEqual({ width: 1536, height: 1024 });
    expect(pictureSize(webp('VP8X', 0, 0, 0, 0, 0xff, 5, 0, 0xff, 3, 0))).toEqual({ width: 1536, height: 1024 });
    expect(pictureSize(webp('VP8L', 0x2f, 0xff, 0xc5, 0xff, 0))).toEqual({ width: 1536, height: 1024 });
    expect(pictureSize(webp('VP8 ', 0, 0, 0, 0x9d, 1, 0x2a, 0, 6, 0, 4))).toEqual({ width: 1536, height: 1024 });
  });

  it('is unknown when the file is no picture, or ends too early', () => {
    expect(pictureSize(bytes())).toBeUndefined();
    expect(pictureSize(bytes(...letters('<html><body></body>')))).toBeUndefined();
    expect(pictureSize(bytes(0x89, ...letters('PNG'), 13, 10, 26, 10, 0, 0))).toBeUndefined();
    expect(pictureSize(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0))).toBeUndefined();
    expect(pictureSize(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0))).toBeUndefined();
  });
});
