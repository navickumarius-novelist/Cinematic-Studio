import type { KeepRequest, SaveRequest, Stored } from './messages';

/** A change that is on this device and not known to be saved yet. */
export interface Pending extends SaveRequest {
  id: string;
  changedAt: number;
  /** Saves that were sent without hearing back. One of them may have arrived after all. */
  sent: string[];
  /** What is stored instead, when the cinematic was changed in two places. */
  conflict?: Stored;
}

/** A version that was not picked, on its way to the earlier states. */
export interface Leftover extends KeepRequest {
  id: string;
}

const PENDING = 'studio.pending.';
const LEFTOVER = 'studio.leftover.';

/**
 * Work that waits to be saved. It lives in the browser's own storage, which is written at once and
 * survives closing the window, and which all windows of the studio on this device share.
 */
export class Outbox {
  /** Holds what the browser would not store, for as long as the window is open. */
  private readonly memory = new Map<string, string>();

  constructor(private readonly storage: Storage) {}

  /** Whether everything waiting would survive closing the window. */
  get safe(): boolean {
    return this.memory.size === 0;
  }

  static owns(key: string | null): boolean {
    return key === null || key.startsWith(PENDING) || key.startsWith(LEFTOVER);
  }

  pending = (): Pending[] => this.all(PENDING);
  leftovers = (): Leftover[] => this.all(LEFTOVER);
  get = (id: string): Pending | undefined => this.parse(PENDING + id);

  put = (change: Pending) => this.write(PENDING + change.id, change);
  remove = (id: string) => this.erase(PENDING + id);
  putLeftover = (state: Leftover) => this.write(LEFTOVER + state.stateId, state);
  removeLeftover = (stateId: string) => this.erase(LEFTOVER + stateId);

  private parse<T>(key: string): T | undefined {
    const text = this.memory.get(key) ?? this.storage.getItem(key);
    return text === null ? undefined : JSON.parse(text);
  }

  private all<T>(prefix: string): T[] {
    const stored = Array.from({ length: this.storage.length }, (_, index) => this.storage.key(index));
    const keys = new Set([...stored, ...this.memory.keys()]);
    return [...keys]
      .filter((key) => key?.startsWith(prefix))
      .map((key) => this.parse<T>(key!))
      .filter((item) => item !== undefined);
  }

  private write(key: string, value: unknown) {
    const text = JSON.stringify(value);
    try {
      this.storage.setItem(key, text);
      this.memory.delete(key);
    } catch {
      this.memory.set(key, text);
    }
  }

  private erase(key: string) {
    this.memory.delete(key);
    this.storage.removeItem(key);
  }
}
