import type { SaveState } from '../saving/studio';
import type { Arriving } from './uploadDesk';

/** What to tell about the files of one cinematic that are on their way, or just were. */
export interface Progress {
  text: string;
  /** From 0 to 1, while it can be told. */
  part?: number;
  state: 'busy' | 'done' | 'failed';
}

const files = (count: number) => (count === 1 ? '1 file' : `${count} files`);

/** `kept` tells whether the cinematic that they came into is saved as well. Without that they would be lost. */
export function progressOf({ uploads, clashes, checking, round }: Arriving, kept: SaveState): Progress | undefined {
  const { ids, saved, skipped, refused } = round;
  const own = uploads.filter(({ id }) => ids.includes(id));
  const active = own.filter(({ failed }) => !failed);
  const failed = own.length - active.length;
  const [first] = active;
  if (first) {
    const sent = active.reduce((sum, { progress }) => sum + progress, 0);
    const done = saved.length + failed;
    return {
      text: ids.length === 1 ? `Uploading ${first.name}` : `Uploading ${done + 1} of ${ids.length}`,
      part: Math.min(1, (saved.length + sent) / (ids.length - failed)),
      state: 'busy',
    };
  }
  if (checking > 0) return { text: 'Checking files…', state: 'busy' };
  // The window with the question stands there instead.
  if (clashes.length > 0) return undefined;

  if (saved.length > 0 && kept === 'saving') return { text: 'Saving…', state: 'busy' };
  const others = [failed > 0 && `${failed} did not upload`, refused > 0 && `${refused} not taken`, skipped > 0 && `${skipped} skipped`].filter(Boolean);
  if (saved.length === 0) {
    // Those that were not taken are named already.
    if (failed + skipped === 0) return undefined;
    const [count, ...more] = failed > 0 ? [failed, skipped] : [skipped];
    const text = `${files(count!)} ${failed > 0 ? 'did not upload' : 'skipped'}`;
    return { text: more[0] ? `${text}, ${more[0]} skipped` : text, state: failed > 0 ? 'failed' : 'done' };
  }
  const all = saved.length > 1 && others.length === 0 ? 'All ' : '';
  const what = saved.length === 1 && others.length === 0 ? saved[0]! : `${all}${files(saved.length)}`;
  const isKept = kept === 'saved';
  const text = [`${what} ${isKept ? 'saved' : 'uploaded, but not saved yet'}`, ...others].join(', ');
  return { text, state: failed > 0 || !isKept ? 'failed' : 'done' };
}
