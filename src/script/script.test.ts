import { describe, expect, it } from 'vitest';

import { newCinematic } from '../data/cinematic';
import { sampleCinematic } from '../data/sample';
import { type Row, toScript } from './script';

const words = ({ kind, item }: Row) => {
  if (kind === 'picture') return item.id;
  return kind === 'line' || kind === 'pause' ? item.text : item.name;
};

describe('the script of a cinematic', () => {
  it('puts everything in the order in which it starts, the picture first and the words last', () => {
    const [first] = toScript(sampleCinematic);
    expect(first?.rows.map(words)).toEqual([
      '01A',
      'Harbour theme',
      'Calm sea',
      'The harbour had been quiet for years.',
      '01B',
      'Only one lamp was still lit every night.',
      '01C',
      'Knock',
      'Is anybody up there?',
      '01D',
      'Mind the third step.',
      'Stairs',
    ]);
  });

  it('leaves nothing out, and numbers the chapters as the timeline does', () => {
    const { shots, lines, music, ambience, effects } = sampleCinematic;
    const script = toScript(sampleCinematic);
    expect(script.map(({ number }) => number)).toEqual(['01', '02', '03', '04']);
    expect(script.flatMap(({ rows }) => rows)).toHaveLength(
      [shots, lines, music, ambience, effects].flat().length,
    );
  });

  it('keeps what comes before the first chapter, and a chapter with nothing in it', () => {
    const script = toScript({
      ...newCinematic('Test', ''),
      chapters: [{ title: 'Late', start: 5, duration: 5 }],
      lines: [{ speaker: 'Ona', text: 'Early', start: 1, duration: 1 }],
    });
    expect(script.map(({ number, rows }) => [number, rows.length])).toEqual([
      [undefined, 1],
      ['01', 0],
    ]);
  });

  it('is empty for a new cinematic', () => {
    expect(toScript(newCinematic('Test', ''))).toEqual([]);
  });
});
