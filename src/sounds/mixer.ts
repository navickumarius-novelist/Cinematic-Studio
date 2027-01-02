import { fileAddress } from '../data/files';
import { decode } from './listen';
import type { Cue } from './sounds';

/** All in seconds. What begins sooner than this is opened ahead, and what begins within a moment is waited for. */
const OPEN_AHEAD = 30;
const WAIT_FOR = 0.5;
/** How long to wait for it. After that it plays without, and what arrives late joins in. */
const PATIENCE = 6;
/** Handed to the browser this much ahead, so that a busy page does not delay a sound. */
const HAND_OVER = 5;
/** A sound that is cut in the middle of a wave clicks, so each begins and ends with a very short slope. */
const SLOPE = 0.012;

/** The browser needs a moment to begin a sound. */
const MOMENT = 0.02;

/** How often to see what comes next, in milliseconds. */
const LOOK_EVERY = 500;
/** What is open and not needed soon is closed beyond this, in bytes. An open sound takes ten to twenty times its file. */
const KEEP_OPEN = 200_000_000;

/** What the mixer tells. */
export interface Told {
  /** A file could not be opened, so it stays silent. */
  onFailed?: (file: string) => void;
  /** The device took the sound away in the middle, as a phone does for a call. */
  onCut?: () => void;
}

/** What the mixer needs from around it. */
export interface Ways {
  /** The sound of this device. Undefined where there is none. */
  context: () => AudioContext | undefined;
  open: (file: string) => Promise<AudioBuffer>;
}

let shared: AudioContext | undefined;
/** One for the whole studio, as a browser allows only a few. */
function deviceSound(): AudioContext | undefined {
  try {
    shared ??= new AudioContext();
    // An iPhone would otherwise be silent whenever its ringer is off, which no video is.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    return shared;
  } catch {
    return undefined;
  }
}

async function openFile(file: string): Promise<AudioBuffer> {
  const answer = await fetch(fileAddress(file), { redirect: 'error' });
  if (!answer.ok) throw new Error(`Opening a sound: ${answer.status}`);
  return decode(await answer.arrayBuffer());
}

const sizeOf = ({ length, numberOfChannels }: AudioBuffer) => length * numberOfChannels * 4;

interface Sounding {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

/** Playing right now: the moment `at` of the cinematic was at `since` on the clock of the sound. */
interface Running {
  context: AudioContext;
  at: number;
  since: number;
  last: number;
}

/**
 * Plays all sounds of a cinematic together. While it plays, its clock is the one that the picture
 * follows, so the two cannot drift apart.
 */
export class Mixer {
  private cues: readonly Cue[] = [];
  private readonly open = new Map<string, AudioBuffer>();
  private readonly opening = new Map<string, Promise<unknown>>();
  private readonly sounding = new Map<string, Sounding>();
  /** Counts the starts and stops, so that what was waited for knows whether it is still wanted. */
  private turn = 0;
  private waiting: number | undefined;
  private running: Running | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  /** Could not be opened this time. Tried again the next time it plays. */
  private readonly failed = new Set<string>();

  constructor(
    private readonly told: Told = {},
    private readonly ways: Ways = { context: deviceSound, open: openFile },
  ) {}

  /** Changes what is heard. What is playing and has not changed goes on. */
  set(cues: readonly Cue[]) {
    this.cues = cues;
    const keys = new Set(cues.map(({ key }) => key));
    for (const key of [...this.sounding.keys()]) if (!keys.has(key)) this.silence(key);
    if (this.running) this.look();
  }

  /** Opens what would be heard first from this moment, so that it can begin at once. */
  prepare(time: number) {
    this.load(time);
  }

  /** Plays from a moment. Called from a click, because without one a phone stays silent. */
  start(time: number) {
    this.stop();
    // Without any sound there is nothing to wait for.
    if (this.cues.length === 0) return;
    this.failed.clear();
    const turn = this.turn;
    const context = this.ways.context();
    if (!context) return;
    this.waiting = time;
    const resumed = context.state === 'running' ? Promise.resolve() : context.resume();
    const needed = this.cues.filter(({ start, duration }) => start < time + WAIT_FOR && start + duration > time);
    this.load(time);
    const ready = Promise.allSettled([resumed, ...needed.map(({ file }) => this.opening.get(file))]);
    const patience = new Promise((done) => setTimeout(done, PATIENCE * 1000));
    void Promise.race([ready, patience]).then(() => {
      if (turn !== this.turn) return;
      this.waiting = undefined;
      // No way to be heard here, so the picture goes on alone.
      if (context.state !== 'running') return;
      this.running = { context, at: time, since: context.currentTime + MOMENT, last: time };
      this.timer = setInterval(() => this.look(), LOOK_EVERY);
      this.look();
    });
  }

  /** Everything goes silent at once. */
  stop() {
    this.turn++;
    this.waiting = undefined;
    this.running = undefined;
    clearInterval(this.timer);
    for (const key of [...this.sounding.keys()]) this.silence(key);
  }

  /** The moment that is heard right now. Undefined when there is no sound to go by. */
  position(): number | undefined {
    if (this.waiting !== undefined) return this.waiting;
    const { running } = this;
    if (!running) return undefined;
    const { context, at, since } = running;
    // Wireless headphones are heard later than the sound is made.
    const late = context.outputLatency || 0;
    running.last = Math.max(running.last, at + context.currentTime - since - late);
    return running.last;
  }

  /** Hands over what begins soon, and opens what comes after that. */
  private look() {
    const { running } = this;
    if (!running) return;
    const { context, at, since } = running;
    // Its clock stands still now, and the picture would with it.
    if (context.state !== 'running') {
      this.stop();
      this.told.onCut?.();
      return;
    }
    const time = at + Math.max(0, context.currentTime - since);
    this.load(time);
    for (const cue of this.cues) {
      const buffer = this.open.get(cue.file);
      if (!buffer || this.sounding.has(cue.key)) continue;
      const end = Math.min(cue.start + cue.duration, cue.start + buffer.duration - cue.from);
      const from = Math.max(cue.start, at + context.currentTime + MOMENT - since);
      if (cue.start > time + HAND_OVER || from >= end) continue;
      this.sound(context, cue, buffer, since + from - at, cue.from + from - cue.start, end - from);
    }
  }

  private sound(context: AudioContext, { key }: Cue, buffer: AudioBuffer, when: number, offset: number, length: number) {
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.connect(gain).connect(context.destination);
    const slope = Math.min(SLOPE, length / 2);
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(1, when + slope);
    gain.gain.setValueAtTime(1, when + length - slope);
    gain.gain.linearRampToValueAtTime(0, when + length);
    source.start(when, offset, length);
    this.sounding.set(key, { source, gain });
  }

  private silence(key: string) {
    const sounding = this.sounding.get(key);
    if (!sounding) return;
    this.sounding.delete(key);
    const { source, gain } = sounding;
    const { currentTime } = gain.context;
    const { value } = gain.gain;
    gain.gain.cancelScheduledValues(currentTime);
    gain.gain.setValueAtTime(value, currentTime);
    gain.gain.linearRampToValueAtTime(0, currentTime + SLOPE);
    source.stop(currentTime + SLOPE);
  }

  private load(time: number) {
    const soon = this.cues.filter(({ start, duration }) => start < time + OPEN_AHEAD && start + duration > time);
    const files = new Set(soon.map(({ file }) => file));
    for (const file of files) {
      if (this.open.has(file) || this.opening.has(file) || this.failed.has(file)) continue;
      const opening = this.ways
        .open(file)
        .then((buffer) => {
          this.open.set(file, buffer);
          // It may have been waited for.
          if (this.running) this.look();
        })
        .catch(() => {
          // What was only opened ahead is nobody's trouble yet, and is tried again when it plays.
          if (this.waiting === undefined && !this.running) return;
          this.failed.add(file);
          this.told.onFailed?.(file);
        })
        .finally(() => this.opening.delete(file));
      this.opening.set(file, opening);
    }
    let size = [...this.open.values()].reduce((sum, buffer) => sum + sizeOf(buffer), 0);
    for (const [file, buffer] of this.open) {
      if (size <= KEEP_OPEN) break;
      if (files.has(file)) continue;
      this.open.delete(file);
      size -= sizeOf(buffer);
    }
  }
}
