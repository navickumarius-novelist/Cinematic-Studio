import type { Chapter } from '../data/cinematic';

/** As on the timeline: "03". */
export const numberOf = (at: number) => String(at + 1).padStart(2, '0');

export const nameOfChapter = ({ title }: Chapter, at: number) => `${numberOf(at)} ${title || 'Untitled'}`;

/** 4.5 → "4.5", 4.04 → "4" */
export const secondsOf = (seconds: number) => String(Math.round(seconds * 10) / 10);
