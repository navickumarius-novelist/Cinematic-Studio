import { MAX_PEAKS } from '../data/check';

/** What can be told about a sound from its file. */
export interface Heard {
  duration: number;
  peaks: string;
}

/** Any rate will do here: the browser adapts a sound to what it is played with. */
const RATE = 44_100;

/** Opens a sound file. Needs no click before it, as playing does. */
export const decode = (content: ArrayBuffer): Promise<AudioBuffer> =>
  new OfflineAudioContext(1, 1, RATE).decodeAudioData(content);

/** Enough for the timeline zoomed in as far as it goes. */
const PARTS_A_SECOND = 40;
/** The letters of `peaks`, from silence to the loudest. */
const LEVELS = 35;

/** How loud each part of a sound is, next to its own loudest one. */
export function peaksOf(channels: readonly Float32Array[], duration: number): string {
  const length = channels[0]?.length ?? 0;
  const count = Math.max(1, Math.min(MAX_PEAKS, Math.ceil(duration * PARTS_A_SECOND)));
  const levels = Array.from({ length: count }, (_, part) => {
    let most = 0;
    const end = Math.floor(((part + 1) * length) / count);
    for (const channel of channels) {
      for (let at = Math.floor((part * length) / count); at < end; at++) most = Math.max(most, Math.abs(channel[at]!));
    }
    return most;
  });
  const top = levels.reduce((most, level) => Math.max(most, level), 0);
  return levels.map((level) => Math.round(top > 0 ? (level / top) * LEVELS : 0).toString(36)).join('');
}

/** Listens to a file from this device. Fails when the browser cannot open it. */
export async function listen(file: Blob): Promise<Heard> {
  const sound = await decode(await file.arrayBuffer());
  const { duration, numberOfChannels } = sound;
  if (!(duration > 0)) throw new Error('There is nothing in this sound');
  const channels = Array.from({ length: numberOfChannels }, (_, index) => sound.getChannelData(index));
  return { duration, peaks: peaksOf(channels, duration) };
}

/**
 * The loudest level, from 0 to 1, of each bar when a sound is drawn `bars` bars wide, `seconds` of it
 * in all, beginning `from` seconds into it. Nothing is left where the clip is longer than its sound.
 */
export function barsOf({ peaks, duration }: Heard, seconds: number, bars: number, from = 0): number[] {
  const perSecond = peaks.length / duration;
  const first = from * perSecond;
  const perBar = perSecond * (seconds / bars);
  return Array.from({ length: bars }, (_, bar) => {
    // Times are not exact, and a part that only just begins is not drawn twice.
    const start = Math.floor(first + bar * perBar + 1e-6);
    let most = 0;
    for (let at = start; at < Math.max(start + 1, Math.floor(first + (bar + 1) * perBar + 1e-6)); at++) {
      most = Math.max(most, parseInt(peaks[at] ?? '0', 36));
    }
    return most / LEVELS;
  });
}
