import { MAX_NAME } from '../data/check';

const isSameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Those of this name, whichever way its letters are written, as Windows compares them. */
export const named = <T extends { name: string }>(all: readonly T[], name: string): T[] =>
  all.filter((one) => isSameName(one.name, name));

/** "boat.jpg" → "boat (2).jpg", or the next number that is free. */
export function freeName(name: string, taken: readonly string[]): string {
  const dot = name.lastIndexOf('.');
  const [base, end] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let number = 2; ; number++) {
    const added = ` (${number})${end}`;
    const free = base.slice(0, Math.max(0, MAX_NAME - added.length)) + added.slice(0, MAX_NAME);
    if (!taken.some((one) => isSameName(one, free))) return free;
  }
}

/** A new name for each of them, so that no two end up the same. */
export function freeNames(names: readonly string[], taken: readonly string[]): string[] {
  const given: string[] = [];
  for (const name of names) given.push(freeName(name, [...taken, ...given]));
  return given;
}
