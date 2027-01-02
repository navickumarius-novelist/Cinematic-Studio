import { isComplete } from '../data/belonging';
import { MAX_NAME } from '../data/check';
import { type Cinematic, newCinematic } from '../data/cinematic';
import { sampleCinematic } from '../data/sample';
import type { Stored } from './messages';
import { Outbox, type Pending } from './outbox';
import { type Service, ServiceError, type Trouble } from './service';

export type SaveState = 'saved' | 'saving' | 'conflict' | Trouble;

export interface Item {
  id: string;
  data: Cinematic;
  changedAt: number;
  state: SaveState;
  /** The other version, when `state` is "conflict". */
  conflict?: Stored;
  /** The invented sample, which is never saved. */
  sample?: boolean;
}

export interface Snapshot {
  /** Newest change first, the sample last. */
  items: Item[];
  /** Whether the saved cinematics have been fetched at least once. */
  loaded: boolean;
  /** What is wrong with the connection to the saving service, if anything. */
  trouble?: Trouble;
  /** When this was put together, for saying how long ago something changed. */
  now: number;
  /** False when the browser would not store waiting work, so it lives only in this window. */
  safe: boolean;
}

export type Choice = 'mine' | 'theirs' | 'both';

export const SAMPLE_ID = 'sample';
const sample: Item = {
  id: SAMPLE_ID,
  data: sampleCinematic,
  changedAt: 0,
  state: 'saved',
  sample: true,
};

export const sameContent = (a: Cinematic, b: Cinematic) => JSON.stringify(a) === JSON.stringify(b);

const silent = <T extends object>(clips: T[]): T[] => clips.map((clip) => ({ ...clip, sound: undefined }));
const withoutFiles = (cinematic: Cinematic): Cinematic => ({
  ...cinematic,
  pictures: undefined,
  sounds: undefined,
  shots: cinematic.shots.map((shot) => ({ ...shot, picture: undefined })),
  lines: cinematic.lines.map((line) => ({ ...line, voice: undefined })),
  music: silent(cinematic.music),
  ambience: silent(cinematic.ambience),
  effects: silent(cinematic.effects),
});
/** Whether the rows of two scripts are the same. A picture or sound that arrives does not change them. */
export const sameRows = (a: Cinematic, b: Cinematic) =>
  a === b || sameContent(withoutFiles(a), withoutFiles(b));

/** Writing is sent in pauses like this one, not letter by letter. On this device it is kept at once. */
export const SEND_AFTER = 1000;

/** Lets one window of the studio save at a time, so two of them never send the same change. */
export type Turn = (work: () => Promise<void>) => Promise<void>;

/**
 * Everything the studio knows about the cinematics. A change goes to this device first and to the
 * saving service after that, and nothing that is stored gets replaced without having been seen.
 */
export class Studio {
  private readonly stored = new Map<string, Stored>();
  /** Changes that another window finished with. They count until the stored version is fetched. */
  private readonly settling = new Map<string, Pending>();
  /** Cinematics the service would not take, although it can be reached. */
  private readonly refused = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private loaded = false;
  private trouble: Trouble | undefined;
  private syncing: Promise<void> | undefined;
  private again = false;
  private sending: ReturnType<typeof setTimeout> | undefined;
  private snapshot: Snapshot;

  constructor(
    private readonly service: Service,
    private readonly outbox: Outbox,
    private readonly turn: Turn = (work) => work(),
  ) {
    this.snapshot = this.look();
  }

  getSnapshot = (): Snapshot => this.snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  create(name: string, description: string): string {
    const id = crypto.randomUUID();
    this.add(id, newCinematic(name, description));
    void this.sync();
    return id;
  }

  /**
   * Changes a cinematic. `seen` is what the change was made to: if it is something else by now,
   * nothing happens and the answer is false. `writing` waits for a pause before sending.
   */
  change(id: string, seen: Cinematic, data: Cinematic, writing = false): boolean {
    const waiting = this.waiting(id);
    const stored = this.stored.get(id);
    const now = waiting?.data ?? stored?.data;
    if (!now || !sameContent(now, seen)) {
      this.refresh();
      return false;
    }
    if (sameContent(now, data)) return true;
    this.outbox.put({
      id,
      baseRev: stored?.rev ?? 0,
      sent: [],
      ...waiting,
      data,
      changedAt: Date.now(),
      saveId: crypto.randomUUID(),
      // The last state in the older form is always kept, however recently another one was.
      keepReplaced: waiting?.keepReplaced || (stored && !isComplete(stored.data) && isComplete(data)) || undefined,
    });
    this.refresh();
    clearTimeout(this.sending);
    if (writing) {
      this.sending = setTimeout(() => {
        this.sending = undefined;
        void this.sync();
      }, SEND_AFTER);
    } else {
      this.sending = undefined;
      void this.sync();
    }
    return true;
  }

  /** Settles a cinematic that was changed in two places. The version not picked is kept as well. */
  resolve(id: string, choice: Choice) {
    const waiting = this.outbox.get(id);
    if (!waiting?.conflict) return;
    const { conflict, ...mine } = waiting;
    if (choice === 'mine') {
      this.outbox.put({ ...mine, baseRev: conflict.rev, keepReplaced: true, sent: [] });
    } else {
      if (choice === 'both') {
        const suffix = ' (2)';
        const name = mine.data.name.slice(0, MAX_NAME - suffix.length) + suffix;
        this.add(crypto.randomUUID(), { ...mine.data, name });
      } else {
        this.outbox.putLeftover({ id, stateId: crypto.randomUUID(), data: mine.data });
      }
      this.learn(conflict);
      this.outbox.remove(id);
    }
    this.refresh();
    void this.sync();
  }

  /** Sends what waits and fetches what is new. Safe to call at any time, as often as needed. */
  sync(): Promise<void> {
    if (this.syncing) {
      this.again = true;
      return this.syncing;
    }
    this.syncing = this.run().finally(() => {
      this.syncing = undefined;
    });
    return this.syncing;
  }

  /** Another window saved this change, or settled it: until fetched, the old version is not news. */
  finishedElsewhere(change: Pending) {
    if (change.conflict) this.learn(change.conflict);
    else this.settling.set(change.id, change);
  }

  setOffline() {
    this.trouble = 'offline';
    this.refresh();
  }

  /** Shows the present state, for example after another window changed what waits. */
  refresh() {
    this.snapshot = this.look();
    this.listeners.forEach((listener) => listener());
  }

  private async run() {
    do {
      this.again = false;
      try {
        await this.turn(() => this.send());
        await this.fetch();
        this.loaded = true;
        this.trouble = undefined;
      } catch (error) {
        this.trouble = error instanceof ServiceError ? error.trouble : 'failed';
        if (!(error instanceof ServiceError)) console.error(error);
      }
      this.refresh();
    } while (this.again);
  }

  /** One cinematic that cannot be saved must not hold up the others. */
  private async send() {
    const attempt = async (id: string, work: () => Promise<void>) => {
      try {
        await work();
        this.refused.delete(id);
      } catch (error) {
        if (!(error instanceof ServiceError) || error.trouble !== 'failed') throw error;
        this.refused.add(id);
      }
    };
    for (const { id, stateId, data } of this.outbox.leftovers()) {
      await attempt(id, async () => {
        await this.service.keep(id, { stateId, data });
        this.outbox.removeLeftover(stateId);
      });
    }
    for (const { id } of this.outbox.pending()) await attempt(id, () => this.sendOne(id));
  }

  private async sendOne(id: string) {
    for (;;) {
      const change = this.outbox.get(id);
      if (!change || change.conflict) return;
      const { baseRev, saveId, data, keepReplaced } = change;
      if (!change.sent.includes(saveId)) {
        this.outbox.put({ ...change, sent: [...change.sent, saveId] });
      }
      const result = await this.service.save(id, { baseRev, saveId, data, keepReplaced });

      // More may have been changed while the answer was on its way.
      const latest = this.outbox.get(id);
      if (!latest) return;
      // Another window got further meanwhile: this answer is not about what waits now.
      if (latest.baseRev !== baseRev) continue;
      if (result.kind === 'missing') {
        this.stored.delete(id);
        this.outbox.put({ ...latest, baseRev: 0, sent: [] });
        continue;
      }
      const stored = result.kind === 'saved' ? result.stored : result.current;
      const own = result.kind === 'saved' || latest.sent.includes(stored.saveId);
      if (own || sameContent(stored.data, latest.data)) {
        this.stored.set(id, stored);
        this.settling.delete(id);
        if (sameContent(stored.data, latest.data)) {
          this.outbox.remove(id);
          this.refresh();
          return;
        }
        this.outbox.put({ ...latest, baseRev: stored.rev, sent: [], keepReplaced: undefined });
        // Still being written: the rest goes after the next pause.
        if (this.sending !== undefined) return;
      } else {
        this.outbox.put({ ...latest, conflict: stored });
        this.refresh();
        return;
      }
    }
  }

  private async fetch() {
    const settled = [...this.settling];
    const versions = await this.service.list();
    // Compared by the save as well: after a database was put back to an earlier day, the same
    // number can stand for something else.
    const news = versions.filter(({ id, rev, saveId }) => {
      const known = this.stored.get(id);
      return known?.rev !== rev || known.saveId !== saveId;
    });
    await Promise.all(
      news.map(async ({ id }) => {
        const stored = await this.service.read(id);
        if (stored) this.stored.set(id, stored);
      }),
    );
    const listed = new Set(versions.map(({ id }) => id));
    for (const id of this.stored.keys()) if (!listed.has(id)) this.stored.delete(id);
    for (const [id, change] of settled) {
      if (this.settling.get(id) === change) this.settling.delete(id);
    }
  }

  private waiting = (id: string) => this.outbox.get(id) ?? this.settling.get(id);

  /** The other side of a conflict may be older than what has been fetched since. */
  private learn(stored: Stored) {
    if (stored.rev > (this.stored.get(stored.id)?.rev ?? 0)) this.stored.set(stored.id, stored);
  }

  private add(id: string, data: Cinematic) {
    const saveId = crypto.randomUUID();
    this.outbox.put({ id, baseRev: 0, saveId, data, changedAt: Date.now(), sent: [] });
    this.refresh();
  }

  private look(): Snapshot {
    const pending = new Map(this.settling);
    for (const change of this.outbox.pending()) pending.set(change.id, change);
    const ids = new Set([...this.stored.keys(), ...pending.keys()]);
    const items = [...ids].map((id) => this.item(id, pending.get(id)));
    items.sort((a, b) => b.changedAt - a.changedAt);
    return {
      items: [...items, sample],
      loaded: this.loaded,
      trouble: this.trouble,
      now: Date.now(),
      safe: this.outbox.safe,
    };
  }

  private item(id: string, waiting: Pending | undefined): Item {
    if (waiting) {
      const { data, changedAt, conflict } = waiting;
      const unsaved = this.trouble ?? (this.refused.has(id) ? 'failed' : 'saving');
      return { id, data, changedAt, conflict, state: conflict ? 'conflict' : unsaved };
    }
    const { data, changedAt } = this.stored.get(id)!;
    return { id, data, changedAt, state: 'saved' };
  }
}
