import { keyed } from '../data/belonging';
import { MAX_NAME } from '../data/check';
import type { Cinematic, Picture, Sound } from '../data/cinematic';
import type { Studio } from '../saving/studio';
import { listen } from '../sounds/listen';
import { bringInSound, follow, sameGoal } from '../sounds/sounds';
import { freeName, named } from './names';
import { type Goal, bringIn } from './pictures';
import { type FileIs, Refused, inTurn, isSame, measure, read, refusalOf, refusals, send } from './upload';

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

/** A file whose name is in Pictures already, until somebody says what to do with it. */
export interface Clash {
  id: string;
  name: string;
  size: number;
  /** Shows the file from this device. */
  preview: string;
  old: Picture;
  /** Both are the same inside. */
  same: boolean;
}
export type Choice = 'replace' | 'skip' | 'rename';
export interface Answer {
  /** The `id` of the clash. */
  id: string;
  choice: Choice;
  /** The new name, for `rename`. */
  name: string;
}

/** What a file becomes in the cinematic. */
type Made = Picture | Sound;

interface Job {
  file: File;
  made: Made;
  /** Made once, so that trying again sends the same. */
  small?: Blob;
  measured: boolean;
  /** The same file is stored already, so it is not sent. */
  stored?: boolean;
}

/** The same file, where it is stored already. */
interface Twin {
  made: Made;
  /** In this cinematic, and not in another one. */
  here: boolean;
}

/** One that is being uploaded right now. */
interface Running {
  id: string;
  file: File;
  /** Gives what it became once it is in its cinematic, or nothing when it did not get there. */
  landed: Promise<Made | undefined>;
}

/** What was asked for at once, or while that was still going on, to tell how it went. */
export interface Round {
  /** Every upload of it, also those that are there by now. */
  ids: string[];
  /** The names of those that are there. */
  saved: string[];
  skipped: number;
  /** Those that were no good, which are named with the reason elsewhere. */
  refused: number;
}

/** What is on its way into one cinematic. */
export interface Arriving {
  uploads: Upload[];
  refused: Refusal[];
  clashes: Clash[];
  /** How many times files are being looked at right now, before they go anywhere. */
  checking: number;
  round: Round;
}
const NO_ROUND: Round = { ids: [], saved: [], skipped: 0, refused: 0 };
const NOTHING: Arriving = { uploads: [], refused: [], clashes: [], checking: 0, round: NO_ROUND };

/** A cinematic that is on screen, where what lands has to go through its Undo. */
export interface Opened {
  data: Cinematic;
  /** Gives false when something else was changed first. */
  land: (picture: Picture, goal: Goal) => boolean;
  /** Changes the cinematic to one that has a new sound. Gives false as well. */
  change: (next: Cinematic) => boolean;
}

const kindOf = ({ sound }: Goal): FileIs => (sound ? 'sound' : 'picture');

const wait = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

/** How often to try to save a file that is stored, while something else changes the cinematic. */
const TRIES = 20;

/**
 * All pictures and sounds on their way. They belong to no screen: an upload goes on when its cinematic is left,
 * and one that failed is still there when somebody comes back. Only closing the studio ends them.
 */
export class UploadDesk {
  private readonly arriving = new Map<string, Arriving>();
  private readonly jobs = new Map<string, Job>();
  /** The files of the clashes, by their `id`. */
  private readonly held = new Map<string, File>();
  private readonly running = new Set<Running>();
  private readonly opened = new Map<string, Opened>();
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly studio: Pick<Studio, 'getSnapshot' | 'change'>,
    private readonly ways = { measure, listen, send, read },
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  of = (id: string): Arriving => this.arriving.get(id) ?? NOTHING;

  /** Whether closing the studio would lose something. */
  get busy() {
    return [...this.arriving.values()].some(({ uploads, clashes }) => uploads.length + clashes.length > 0);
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
    this.follow(id, opened.data);
    return () => {
      if (this.opened.get(id) === opened) this.opened.delete(id);
    };
  }

  /** Keeps sounds on their way pointed at the line or clip they are for, whatever is changed around it. */
  private follow(id: string, data: Cinematic) {
    let moved = false;
    const uploads = this.of(id).uploads.map((one) => {
      if (!one.sound || !('on' in one.sound)) return one;
      const on = follow(one.sound.on, data);
      // One that is gone stays as it was. Nothing is found for it when it lands.
      if (!on || on === one.sound.on) return one;
      moved = true;
      return { ...one, sound: { ...one.sound, on } };
    });
    if (moved) this.change(id, () => ({ uploads }));
  }

  /**
   * Takes files from this device. Those that are no good are named, and the rest still go in. When one
   * is for no shot and its name is in Pictures already, it waits for an answer.
   */
  async upload(id: string, files: readonly File[], goal: Goal = {}) {
    this.begin(id);
    this.change(id, ({ checking }) => ({ checking: checking + 1 }));
    try {
      await this.take(id, files, goal);
    } finally {
      this.change(id, ({ checking }) => ({ checking: checking - 1 }));
    }
  }

  /** What comes now is told about together with what still goes on, and not with what has ended. */
  private begin(id: string) {
    const { uploads, clashes, checking } = this.of(id);
    if (checking === 0 && clashes.length === 0 && uploads.every(({ failed }) => failed)) this.seen(id);
  }

  /** How it went has been told. A newer round is left alone. */
  seen(id: string, round = this.of(id).round) {
    if (this.of(id).round === round) this.change(id, () => ({ round: NO_ROUND }));
  }

  private async take(id: string, files: readonly File[], goal: Goal) {
    const clashes: Clash[] = [];
    for (const file of files) {
      const why = await refusalOf(file, kindOf(goal));
      if (why) {
        this.refuse(id, file.name, why);
        continue;
      }
      if (goal.shot !== undefined || goal.replaces !== undefined || goal.sound) {
        this.add(id, file, goal);
        continue;
      }
      // It was dropped again while it is asked about.
      if (await this.isHeld(id, file)) continue;
      // Chosen twice at once, or again before the first has landed or after it failed.
      const first = await this.sameOnItsWay(id, file);
      if (first && !first.failed) {
        this.refuse(id, file.name, refusals.arriving);
        continue;
      }
      // This time it was asked for as a picture only, so it does not take the place it was for before.
      if (first) this.discard(id, first.id);
      const clash = await this.clashOf(id, file);
      if (clash) {
        this.held.set(clash.id, file);
        clashes.push(clash);
      } else {
        const arriving = this.of(id).uploads.map(({ name }) => ({ name }));
        // Another one of this name has not landed yet, so there is nothing to compare it with.
        this.add(id, file, goal, named(arriving, file.name).length > 0 ? this.nameFor(id, file.name) : file.name);
      }
    }
    // All at once, so that what is chosen for all is for each of them.
    if (clashes.length > 0) this.change(id, (now) => ({ clashes: [...now.clashes, ...clashes] }));
  }

  private nameFor(id: string, name: string) {
    return freeName(name, [...(this.dataOf(id)?.pictures ?? []), ...this.of(id).uploads].map((one) => one.name));
  }

  private async isHeld(id: string, file: File) {
    for (const { id: key, name } of this.of(id).clashes) {
      const other = this.held.get(key);
      if (other && name === file.name && (await isSame(file, other).catch(() => false))) return true;
    }
    return false;
  }

  /** What was decided about files whose names were there already. */
  answer(id: string, answers: readonly Answer[]) {
    const replaced = new Set<string>();
    for (const { id: key, choice, name } of answers) {
      const clash = this.of(id).clashes.find((one) => one.id === key);
      const file = this.held.get(key);
      if (!clash || !file) continue;
      this.held.delete(key);
      URL.revokeObjectURL(clash.preview);
      this.change(id, ({ clashes }) => ({ clashes: clashes.filter((one) => one !== clash) }));
      const { old } = clash;
      // Replacing a picture with itself would change nothing. It can have become another one meanwhile.
      const same = clash.same && this.dataOf(id)?.pictures?.find((one) => one.id === old.id)?.file === old.file;
      if (choice === 'replace' && (!same || replaced.has(old.id))) {
        // Two files cannot both take the place of one picture, so the second is kept beside it.
        if (replaced.has(old.id)) this.add(id, file, { again: true }, this.nameFor(id, file.name));
        else this.add(id, file, { replaces: old.id });
        replaced.add(old.id);
      } else if (choice === 'rename') this.add(id, file, { again: true }, name);
      else if (choice === 'skip') this.change(id, ({ round }) => ({ round: { ...round, skipped: round.skipped + 1 } }));
      // What was asked for is there already, so for whoever asked it is saved and not skipped.
      else {
        this.change(id, ({ round }) => ({
          round: { ...round, ids: [...round.ids, key], saved: [...round.saved, old.name] },
        }));
        // Another one that should replace it too would take it away again.
        replaced.add(old.id);
      }
    }
  }

  private add(id: string, file: File, goal: Goal, called = file.name) {
    const data = this.dataOf(id);
    const was = keyed(data?.shots ?? []).find(({ key }) => key === goal.shot)?.picture;
    const prompt = data?.pictures?.find((one) => one.id === goal.replaces)?.prompt;
    const name = called.slice(0, MAX_NAME);
    const common = { id: crypto.randomUUID(), file: crypto.randomUUID(), name, size: file.size, addedAt: 0 };
    const made: Made = goal.sound
      ? { ...common, duration: 0, peaks: '' }
      : { ...common, width: 0, height: 0 };
    // A sound has nowhere to go but its place, so the one that was asked for last is the only one.
    for (const { id: key, sound } of this.of(id).uploads) {
      if (goal.sound && sound && sameGoal(goal.sound, sound)) this.discard(id, key, 'refused');
    }
    const preview = URL.createObjectURL(file);
    const added: Upload = { ...goal, was, prompt, id: made.id, name, preview, progress: 0, failed: false };
    this.jobs.set(added.id, { file, measured: false, made });
    this.change(id, ({ uploads, round }) => ({
      round: { ...round, ids: [...round.ids, added.id] },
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
    this.start(id, added.id);
  }

  /** The picture that has the name of this file already: the same one, or else the newest. */
  private async clashOf(id: string, file: File): Promise<Clash | undefined> {
    const all = named(this.dataOf(id)?.pictures ?? [], file.name.slice(0, MAX_NAME));
    let old = all.at(-1);
    let same = false;
    for (const one of all) {
      if (one.size !== file.size) continue;
      same = await this.ways.read(one.file).then(
        (stored) => isSame(file, stored),
        // It cannot be compared now, so it counts as another one.
        () => false,
      );
      if (same) {
        old = one;
        break;
      }
    }
    const { name, size } = file;
    return old && { id: crypto.randomUUID(), name, size, preview: URL.createObjectURL(file), old, same };
  }

  retry(id: string, key: string) {
    this.begin(id);
    this.change(id, ({ round }) => ({ round: { ...round, ids: [...new Set([...round.ids, key])] } }));
    this.update(id, key, { failed: false, progress: 0 });
    this.start(id, key);
  }

  /** Gives up on one that did not upload, or is done with one that did. */
  discard(id: string, key: string, why: 'dismissed' | 'refused' | 'saved' = 'dismissed') {
    const upload = this.find(id, key);
    if (!upload) return;
    this.jobs.delete(key);
    URL.revokeObjectURL(upload.preview);
    this.change(id, ({ uploads, round }) => ({
      uploads: uploads.filter((one) => one.id !== key),
      round:
        why === 'saved'
          ? { ...round, saved: [...round.saved, upload.name] }
          : {
              ...round,
              ids: round.ids.filter((one) => one !== key),
              skipped: round.skipped + Number(why === 'dismissed' && round.ids.includes(key)),
            },
    }));
    // Somebody who dismisses the last one knows how it went.
    if (why === 'dismissed' && this.of(id).uploads.every(({ failed }) => failed)) this.seen(id);
  }

  /** The refusals have been read. */
  dismiss(id: string) {
    this.change(id, () => ({ refused: [] }));
  }

  private start(id: string, key: string) {
    void inTurn(async () => {
      const file = this.jobs.get(key)?.file;
      if (!file) return;
      // Only those that began before this one, so that no two can wait for each other.
      const before = [...this.running];
      const now: Running = { id, file, landed: this.run(id, key, before) };
      this.running.add(now);
      await now.landed;
      this.running.delete(now);
    });
  }

  private async sameOnItsWay(id: string, file: File): Promise<Upload | undefined> {
    for (const { id: key } of this.of(id).uploads) {
      const other = this.jobs.get(key)?.file;
      // Asked for again, because it can have landed or failed meanwhile.
      if (other && (await isSame(file, other).catch(() => false))) return this.find(id, key);
    }
    return undefined;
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
    this.change(id, ({ refused, round }) => ({
      refused: [...refused, { name, why }],
      round: { ...round, refused: round.refused + 1 },
    }));
  }

  private async run(id: string, key: string, before: readonly Running[]): Promise<Made | undefined> {
    const job = this.jobs.get(key);
    if (!job) return undefined;
    const { file, made } = job;
    const is: FileIs = 'peaks' in made ? 'sound' : 'picture';
    try {
      // Each time it is tried, as the same file can have come in meanwhile.
      if (!job.stored) {
        const twin = (await this.twinAmong(before, id, file)) ?? (await this.twinOf(id, file, is));
        if (twin) {
          if (is === 'picture' && twin.here && this.changesNothing(id, key, twin.made.file)) throw new Refused(refusals.already);
          // It may have been measured before, when it could not be compared.
          if ('width' in made) delete made.small;
          // All but what is its own: that it is here, when it came and what it was called.
          Object.assign(made, { ...twin.made, prompt: undefined, id: made.id, name: made.name, addedAt: 0 });
          if ('prompt' in made) delete made.prompt;
          job.stored = true;
          job.measured = true;
        }
      }
      if (!job.measured) {
        try {
          if (is === 'sound') Object.assign(made, await this.ways.listen(file));
          else {
            const { small, ...size } = await this.ways.measure(file);
            Object.assign(made, size, small && { small: crypto.randomUUID() });
            job.small = small;
          }
          job.measured = true;
        } catch {
          throw new Refused(refusals.damaged[is]);
        }
      }
      const { small } = job;
      const smallSize = small?.size ?? 0;
      const sent = (bytes: number) => this.update(id, key, { progress: bytes / (smallSize + file.size) });
      if (!job.stored) {
        if (small && 'small' in made && made.small) await this.ways.send(made.small, small, sent);
        await this.ways.send(made.file, file, (bytes) => sent(smallSize + bytes), is);
        // Trying again after this only has to put it into the cinematic.
        job.stored = true;
      }
      const landing = { ...made, addedAt: Date.now() };
      if (!(await this.land(id, key, landing))) {
        throw new Error('The cinematic kept changing');
      }
      this.discard(id, key, 'saved');
      return landing;
    } catch (error) {
      // Nobody waits for it any more.
      if (!this.find(id, key)) return undefined;
      if (error instanceof Refused) {
        this.refuse(id, made.name, error.message);
        this.discard(id, key, 'refused');
      } else {
        this.update(id, key, { failed: true });
      }
      return undefined;
    }
  }

  /** Whether a file that is here already is also where this upload should put it. */
  private changesNothing(id: string, key: string, file: string) {
    const { shot, replaces, again } = this.find(id, key) ?? {};
    if (again) return false;
    if (shot === undefined && replaces === undefined) return true;
    const data = this.dataOf(id);
    const there = replaces ?? keyed(data?.shots ?? []).find((one) => one.key === shot)?.picture;
    return data?.pictures?.find((one) => one.id === there)?.file === file;
  }

  /** The same file among those that began to upload before this one. Waits until it is there. */
  private async twinAmong(before: readonly Running[], id: string, file: File): Promise<Twin | undefined> {
    for (const one of before) {
      if (!(await isSame(file, one.file).catch(() => false))) continue;
      const made = await one.landed;
      if (made) return { made, here: one.id === id };
    }
    return undefined;
  }

  /**
   * The same file, where it is stored already: in this cinematic, or else in another one. Two files
   * of exactly the same size are hardly ever different, so hardly any is read for nothing.
   */
  private async twinOf(id: string, file: File, is: FileIs): Promise<Twin | undefined> {
    const others = this.studio.getSnapshot().items.filter((item) => item.id !== id);
    const inside = (data: Cinematic | undefined, here: boolean) =>
      ((is === 'sound' ? data?.sounds : data?.pictures) ?? [])
        .filter(({ size }) => size === file.size)
        .map((made: Made) => ({ made, here }));
    const looked = new Set<string>();
    for (const one of [...inside(this.dataOf(id), true), ...others.flatMap(({ data }) => inside(data, false))]) {
      if (looked.has(one.made.file)) continue;
      looked.add(one.made.file);
      try {
        if (await isSame(file, await this.ways.read(one.made.file))) return one;
      } catch {
        // It cannot be compared now, so it counts as another one.
      }
    }
    return undefined;
  }

  /** Puts the picture or sound into the cinematic as it is by now, on screen or wherever it was left. */
  private async land(id: string, key: string, made: Made): Promise<boolean> {
    for (let tries = 0; tries < TRIES; tries++) {
      const goal: Goal = this.find(id, key) ?? {};
      const opened = this.opened.get(id);
      const data = this.dataOf(id);
      if (!data) return false;
      if ('peaks' in made) {
        // Given up for another one meanwhile.
        if (!goal.sound) return false;
        const next = bringInSound(data, made, goal.sound);
        if (!next) throw new Refused(refusals.noPlace);
        if (opened ? opened.change(next) : this.studio.change(id, data, next)) return true;
      } else if (opened ? opened.land(made, goal) : this.studio.change(id, data, bringIn(data, made, goal))) return true;
      await wait(50);
    }
    return false;
  }
}
