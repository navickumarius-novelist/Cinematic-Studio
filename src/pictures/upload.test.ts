import { describe, expect, it } from 'vitest';

import { MAX_PICTURE } from '../data/files';
import { formatSize, inTurn, refusalOf } from './upload';

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const WEBP = new TextEncoder().encode('RIFF1234WEBPVP8 ');

describe('files', () => {
  it('takes pictures up to 14 MB', async () => {
    expect(await refusalOf(new Blob([JPG]))).toBeUndefined();
    expect(await refusalOf(new Blob([WEBP]))).toBeUndefined();
    expect(await refusalOf(new Blob([JPG, new Uint8Array(MAX_PICTURE - JPG.length)]))).toBeUndefined();
  });

  it('says why it refuses one', async () => {
    const large = new Blob([JPG, new Uint8Array(MAX_PICTURE)]);
    expect(await refusalOf(large)).toBe('is 14.1 MB. A picture can be up to 14 MB.');
    for (const other of ['', 'RIFF1234WAVE', '%PDF-1.7 and more']) {
      expect(await refusalOf(new Blob([other], { type: 'image/png' }))).toContain('is not a picture');
    }
  });

  it('writes sizes as they are read', () => {
    expect([10, 2048, 3_460_301, MAX_PICTURE].map(formatSize)).toEqual(['1 KB', '2 KB', '3.3 MB', '14 MB']);
  });
});

it('works on three at once, also after one has failed', async () => {
  let now = 0;
  let most = 0;
  const work = (index: number) =>
    inTurn(async () => {
      most = Math.max(most, ++now);
      await new Promise((done) => setTimeout(done, 2));
      now--;
      if (index === 1) throw new Error('No');
      return index;
    });
  const results = await Promise.allSettled([...Array(8).keys()].map(work));
  expect(most).toBe(3);
  expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(7);
  expect(await inTurn(async () => 'free again')).toBe('free again');
});
