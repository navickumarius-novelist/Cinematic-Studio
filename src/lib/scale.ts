import { clamp } from './time';

/** Zoom of the timeline, in pixels per second. */
export const DEFAULT_SCALE = 32;
const MIN_SCALE = 4;
const MAX_SCALE = 160;

/** Room a number needs in the ruler before the next one. */
const MIN_LABEL_GAP = 96;

const STEPS = [
  { label: 1, tick: 0.2 },
  { label: 2, tick: 0.5 },
  { label: 5, tick: 1 },
  { label: 10, tick: 2 },
  { label: 30, tick: 5 },
  { label: 60, tick: 10 },
];

/** How many seconds lie between numbers, and between small ticks, at this zoom. */
export function rulerStep(scale: number): { label: number; tick: number } {
  return STEPS.find((step) => step.label * scale >= MIN_LABEL_GAP) ?? { label: 60, tick: 10 };
}

/** The zoom after one wheel movement. Scrolling up (negative) zooms in. */
export function zoomBy(scale: number, wheelPixels: number): number {
  return clamp(scale * Math.exp(-wheelPixels * 0.0015), MIN_SCALE, MAX_SCALE);
}
