const twoDigits = (value: number) => String(value).padStart(2, '0');

/** 36.44 → "00:36.4". Counts whole tenths first, so 59.96 never shows as "00:60.0". */
export function formatTimecode(seconds: number): string {
  const tenths = Math.floor(seconds * 10 + 1e-6);
  const whole = Math.floor(tenths / 10);
  return `${formatClock(whole)}.${tenths % 10}`;
}

/** 95 → "01:35" */
export function formatClock(seconds: number): string {
  return `${twoDigits(Math.floor(seconds / 60))}:${twoDigits(Math.floor(seconds % 60))}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
