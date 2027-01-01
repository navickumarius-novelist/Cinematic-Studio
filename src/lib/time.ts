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

/** 4.5 → "4.5", 4.04 → "4" */
export const secondsOf = (seconds: number) => String(Math.round(seconds * 10) / 10);

/** When something was changed, as it reads in a list: "Today, 14:20", "Yesterday", "28 Dec". */
export function formatChanged(changedAt: number, now: number): string {
  const date = new Date(changedAt);
  const today = new Date(now);
  // Counted in calendar days, so a day of 23 or 25 hours changes nothing.
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  const daysAgo = day(today) - day(date);
  if (daysAgo === 0) return `Today, ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
  if (daysAgo === 1) return 'Yesterday';
  return formatDay(changedAt, now);
}

/** A day as it reads in a list: "28 Dec", and with its year when that is another one. */
export function formatDay(time: number, now: number): string {
  const date = new Date(time);
  const year = date.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year });
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
