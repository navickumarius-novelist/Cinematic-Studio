import { keyed } from '../data/belonging';
import { MAX_NAME } from '../data/check';
import type { Cinematic, Picture } from '../data/cinematic';
import type { Studio } from '../saving/studio';
import { type Goal, bringIn } from './pictures';
import { Refused, inTurn, isSame, measure, read, refusalOf, refusals, send } from './upload';

export interface Upload extends Goal {
  id: string;
  name: string;
  /** Shows the picture from this device while it is on its way. */
  preview: string;
  /** From 0 to 1. */
  progress: number;
  failed: boolean;
}

/** A file that was not taken, and why. */
export interface Refusal {
  name: string;
  why: string;
}

interface Job {
  file: File;
  picture: Picture;
  /** Made once, so that trying again sends the same. */
  small?: Blob;
  measured: boolean;
  /** The same file is stored already, so it is not sent. */
  stored?: boolean;
}

/** What is on its way into one cinematic. */
export interface Arriving {
  uploads: Upload[];
  refused: Refusal[];
}
const NOTHING: Arriving = { uploads: [], refused: [] };

/** A cinematic that is on screen, where what lands has to go through its Undo. */
export interface Opened {
  data: Cinematic;
  /** Gives false when something else was changed first. */
  land: (picture: Picture, goal: Goal) => boolean;
}

const wait = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

/** How often to try to save a picture that is stored, while something else changes the cinematic. */
const TRIES = 20;

/**
 * All pictures on their way. They belong to no screen: an upload goes on when its cinematic is left,
 * and one that failed is still there when somebody comes back. Only closing the studio ends them.
 */
export class UploadDesk {
  private readonly arriving = new Map<string, Arriving>();
  private readonly jobs = new Map<string, Job>();
  private readonly opened = new Map<string, Opened>();
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly studio: Pick<Studio, 'getSnapshot' | 'change'>,
    private readonly ways = { measure, send, read },
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  of = (id: string): Arriving => this.arriving.get(id) ?? NOTHING;

  /** Whether closing the studio would lose something. */
  get busy() {
    return [...this.arriving.values()].some(({ uploads }) => uploads.length > 0);
  }

  /** Tells what is on screen, until the answer is called. */
  open(id: string, opened: Opened) {
    this.opened.set(id, opened);
    // A shot that is gone stays gone for an upload: one added later can get the same key.
    const keys = keyed(opened.data.shots).map(({ key }) => key);
    const lost = ({ shot }: Upload) => shot !== undefined && !keys.includes(shot);
    if (this.of(id).uploads.some(lost)) {
      this.change(id, ({ uploads }) => ({
        uploads: uploads.map((one) => (lost(one) ? { ...one, shot: undefined } : one)),
      }));
    }
    return () => {
      if (this.opened.get(id) === opened) this.opened.delete(id);
    };
  }

  /** Takes files from this device. Those that are no good are named, and the rest still go in. */
  async upload(id: string, files: readonly File[], goal: Goal = {}) {
    for (const file of files) {
      const why = await refusalOf(file);
      if (why) {
        this.refuse(id, file.name, why);
        continue;
      }
      // Chosen twice at once, or again before the first has landed.
      if (goal.shot === undefined && goal.replaces === undefined && (await this.isOnItsWay(id, file))) {
        this.refuse(id, file.name, refusals.already);
        continue;
      }
      const data = this.dataOf(id);
      const was = keyed(data?.shots ?? []).find(({ key }) => key === goal.shot)?.picture;
      const prompt = data?.pictures?.find((one) => one.id === goal.replaces)?.prompt;
      const name = file.name.slice(0, MAX_NAME);
      const picture = { id: crypto.randomUUID(), file: crypto.randomUUID(), name, size: file.size };
      const preview = URL.createObjectURL(file);
      const added: Upload = { ...goal, was, prompt, id: picture.id, name, preview, progress: 0, failed: false };
      this.jobs.set(added.id, { file, measured: false, picture: { ...picture, width: 0, height: 0, addedAt: 0 } });
      this.change(id, ({ uploads }) => ({
        // The one that was asked for last gets the place. An earlier one still goes into Pictures.
        uploads: [
          added,
          ...uploads.map((one) => ({
            ...one,
            shot: one.shot === goal.shot ? undefined : one.shot,
            replaces: one.replaces === goal.replaces ? undefined : one.replaces,
          })),
        ],
      }));
      void inTurn(() => this.run(id, added.id));
    }
  }

  retry(id: string, key: string) {
    this.update(id, key, { failed: false, progress: 0 });
    void inTurn(() => this.run(id, key));
  }

  /** Gives up on one that did not upload, or is done with one that did. */
  discard(id: string, key: string) {
    const upload = this.find(id, key);
    if (!upload) return;
    this.jobs.delete(key);
    URL.revokeObjectURL(upload.preview);
    this.change(id, ({ uploads }) => ({ uploads: uploads.filter((one) => one.id !== key) }));
  }

  /** The refusals have been read. */
  dismiss(id: string) {
    this.change(id, () => ({ refused: [] }));
  }

  private async isOnItsWay(id: string, file: File) {
    for (const { id: key } of this.of(id).uploads) {
      const other = this.jobs.get(key)?.file;
      if (other && (await isSame(file, other).catch(() => false))) return true;
    }
    return false;
  }

  private find = (id: string, key: string) => this.of(id).uploads.find((one) => one.id === key);

  private dataOf = (id: string) =>
    this.opened.get(id)?.data ?? this.studio.getSnapshot().items.find((item) => item.id === id)?.data;

  private change(id: string, how: (now: Arriving) => Partial<Arriving>) {
    const now = this.of(id);
    this.arriving.set(id, { ...now, ...how(now) });
    this.listeners.forEach((listener) => listener());
  }

  private update(id: string, key: string, change: Partial<Upload>) {
    this.change(id, ({ uploads }) => ({
      uploads: uploads.map((one) => (one.id === key ? { ...one, ...change } : one)),
    }));
  }

  private refuse(id: string, name: string, why: string) {
    this.change(id, ({ refused }) => ({ refused: [...refused, { name, why }] }));
  }

  private async run(id: string, key: string) {
    const job = this.jobs.get(key);
    if (!job) return;
    const { file, picture } = job;
    try {
      if (!job.measured) {
        const twin = await this.twinOf(id, file);
        if (twin) {
          const { shot, replaces } = this.find(id, key) ?? {};
          if (twin.here && shot === undefined && (replaces === undefined || replaces === twin.picture.id)) {
            throw new Refused(refusals.already);
          }
          const { file: same, small, width, height } = twin.picture;
          Object.assign(picture, { file: same, width, height }, small && { small });
          job.stored = true;
          job.measured = true;
        }
      }
      if (!job.measured) {
        try {
          const { small, ...size } = await this.ways.measure(file);
          Object.assign(picture, size, small && { small: crypto.randomUUID() });
          job.small = small;
          job.measured = true;
        } catch {
          throw new Refused(refusals.damaged);
        }
      }
      const { small } = job;
      const before = small?.size ?? 0;
      const sent = (bytes: number) => this.update(id, key, { progress: bytes / (before + file.size) });
      if (!job.stored) {
        if (small && picture.small) await this.ways.send(picture.small, small, sent);
        await this.ways.send(picture.file, file, (bytes) => sent(before + bytes));
      }
      if (!(await this.land(id, key, { ...picture, addedAt: Date.now() }))) {
        throw new Error('The cinematic kept changing');
      }
      this.discard(id, key);
    } catch (error) {
      if (error instanceof Refused) {
        this.refuse(id, picture.name, error.message);
        this.discard(id, key);
      } else {
        this.update(id, key, { failed: true });
      }
    }
  }

  /**
   * The same file, where it is stored already: in this cinematic, or else in another one. Two files
   * of exactly the same size are hardly ever different, so hardly any is read for nothing.
   */
  private async twinOf(id: string, file: File): Promise<{ picture: Picture; here: boolean } | undefined> {
    const others = this.studio.getSnapshot().items.filter((item) => item.id !== id);
    const inside = (data: Cinematic | undefined, here: boolean) =>
      (data?.pictures ?? []).filter(({ size }) => size === file.size).map((picture) => ({ picture, here }));
    const looked = new Set<string>();
    for (const one of [...inside(this.dataOf(id), true), ...others.flatMap(({ data }) => inside(data, false))]) {
      if (looked.has(one.picture.file)) continue;
      looked.add(one.picture.file);
      try {
        if (await isSame(file, await this.ways.read(one.picture.file))) return one;
      } catch {
        // It cannot be compared, so it counts as another one.
      }
    }
    return undefined;
  }

  /** Puts the picture into the cinematic as it is by now, on screen or wherever it was left. */
  private async land(id: string, key: string, picture: Picture): Promise<boolean> {
    for (let tries = 0; tries < TRIES; tries++) {
      const goal = this.find(id, key) ?? {};
      const opened = this.opened.get(id);
      const data = this.dataOf(id);
      if (!data) return false;
      if (opened ? opened.land(picture, goal) : this.studio.change(id, data, bringIn(data, picture, goal))) return true;
      await wait(50);
    }
    return false;
  }
}
