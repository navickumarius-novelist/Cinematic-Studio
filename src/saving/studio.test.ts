import { beforeEach, describe, expect, it, vi } from 'vitest';

import { complete } from '../data/belonging';
import type { Stored } from './messages';
import { Outbox } from './outbox';
import { type SaveResult, type Service, ServiceError, type Trouble } from './service';
import { type Item, SEND_AFTER, Studio } from './studio';

/** Stands in for the saving service, with the same rules, and can be cut off. */
class FakeService implements Service {
  readonly stored = new Map<string, Stored>();
  readonly kept: string[] = [];
  trouble: Trouble | undefined;
  /** The next save arrives, but the connection drops before the answer does. */
  loseAnswer = false;
  /** The answer to the next save arrives only when this is done. */
  slowAnswer: Promise<void> | undefined;
  /** Runs while a save is on its way. */
  during: (() => void) | undefined;

  private check() {
    if (this.trouble) throw new ServiceError(this.trouble);
  }

  async list() {
    this.check();
    return [...this.stored.values()].map(({ id, rev, saveId }) => ({ id, rev, saveId }));
  }

  async read(id: string) {
    this.check();
    return this.stored.get(id);
  }

  async save(id: string, { baseRev, saveId, data, keepReplaced }: Parameters<Service['save']>[1]): Promise<SaveResult> {
    this.check();
    const during = this.during;
    this.during = undefined;
    during?.();
    const current = this.stored.get(id);
    if (current && current.rev !== baseRev) return { kind: 'refused', current };
    if (!current && baseRev > 0) return { kind: 'missing' };
    if (current && keepReplaced) this.kept.push(current.data.name);
    const stored = { id, rev: baseRev + 1, saveId, data, changedAt: Date.now() };
    this.stored.set(id, stored);
    const slowAnswer = this.slowAnswer;
    this.slowAnswer = undefined;
    await slowAnswer;
    if (this.loseAnswer) {
      this.loseAnswer = false;
      this.trouble = 'offline';
      throw new ServiceError('offline');
    }
    return { kind: 'saved', stored };
  }

  async keep(_id: string, { data }: Parameters<Service['keep']>[1]) {
    this.check();
    this.kept.push(data.name);
  }
}

function fakeStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
    clear: () => values.clear(),
  };
}

let service: FakeService;
let storage: Storage;
let studio: Studio;
/** Another device, or the same one after the window was closed when it gets the same storage. */
const open = (own = fakeStorage()) => new Studio(service, new Outbox(own));

const find = (id: string, where = studio): Item => {
  const item = where.getSnapshot().items.find((candidate) => candidate.id === id);
  if (!item) throw new Error('Not in the list');
  return item;
};
const rename = (id: string, name: string, where = studio) => {
  const { data } = find(id, where);
  return where.change(id, data, { ...data, name });
};
const storedName = (id: string) => service.stored.get(id)?.data.name;

/** A cinematic that both devices have, renamed on each without the other knowing. */
async function changedInTwoPlaces() {
  const id = studio.create('Boats', '');
  await studio.sync();
  const phone = open();
  await phone.sync();
  service.trouble = 'offline';
  rename(id, 'Mine');
  await studio.sync();
  service.trouble = undefined;
  rename(id, 'Theirs', phone);
  await phone.sync();
  await studio.sync();
  return { id, phone };
}

beforeEach(() => {
  service = new FakeService();
  storage = fakeStorage();
  studio = open(storage);
});

describe('a cinematic saved in the older form', () => {
  const shot = { id: '01A', start: 0, duration: 4, palette: { sky: '#29292d', haze: '#29292d', ground: '#29292d' } };

  it('is kept as it was at its first change, and only then', async () => {
    const id = studio.create('Old', '');
    await studio.sync();
    const { data } = find(id);
    studio.change(id, data, { ...data, duration: 4, shots: [shot] });
    await studio.sync();
    rename(id, 'Renamed');
    await studio.sync();
    expect(service.kept).toEqual([]);
    const old = find(id).data;
    studio.change(id, old, complete(old));
    await studio.sync();
    expect(service.kept).toEqual(['Renamed']);
    rename(id, 'Later');
    await studio.sync();
    expect(service.kept).toEqual(['Renamed']);
  });
});

describe('work of an older copy that could never be saved', () => {
  it('gets its music mended and is saved', async () => {
    const id = studio.create('Storm', '');
    await studio.sync();
    const { data } = find(id);
    service.trouble = 'offline';
    studio.change(id, data, { ...data, music: [{ name: 'Theme', start: 9, duration: -2 }] });
    await studio.sync();
    service.trouble = undefined;
    const later = open(storage);
    await later.sync();
    expect(find(id, later).state).toBe('saved');
    expect(service.stored.get(id)?.data.music).toEqual([{ name: 'Theme', start: 9, duration: 0.5 }]);
  });
});

describe('saving', () => {
  it('saves by itself and shows it', async () => {
    const id = studio.create('Boats', 'On a river');
    expect(find(id).state).toBe('saving');
    await studio.sync();
    expect(find(id).state).toBe('saved');
    rename(id, 'Paper Boats');
    await studio.sync();
    expect(storedName(id)).toBe('Paper Boats');
    expect(service.stored.get(id)?.rev).toBe(2);
  });

  it('keeps writing on the device at once, and sends it after a pause', async () => {
    const id = studio.create('Boats', '');
    await studio.sync();
    vi.useFakeTimers();
    try {
      for (const name of ['B', 'Bo', 'Boa']) {
        const { data } = find(id);
        studio.change(id, data, { ...data, name }, true);
        expect(find(id, open(storage)).data.name).toBe(name);
        await vi.advanceTimersByTimeAsync(SEND_AFTER - 1);
      }
      expect(storedName(id)).toBe('Boats');
      await vi.advanceTimersByTimeAsync(1);
      expect(storedName(id)).toBe('Boa');
      expect(service.stored.get(id)?.rev).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not send letter by letter when writing goes on during a save', async () => {
    const id = studio.create('Boats', '');
    await studio.sync();
    vi.useFakeTimers();
    try {
      const write = (name: string) => {
        const { data } = find(id);
        studio.change(id, data, { ...data, name }, true);
      };
      write('B');
      service.during = () => write('Bo');
      await vi.advanceTimersByTimeAsync(SEND_AFTER);
      expect(storedName(id)).toBe('B');
      await vi.advanceTimersByTimeAsync(SEND_AFTER);
      expect(storedName(id)).toBe('Bo');
      expect(find(id).state).toBe('saved');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows a change made on another device', async () => {
    const id = studio.create('Boats', '');
    await studio.sync();
    const phone = open();
    await phone.sync();
    rename(id, 'Paper Boats', phone);
    await phone.sync();
    await studio.sync();
    expect(find(id)).toMatchObject({ state: 'saved', data: { name: 'Paper Boats' } });
  });

  it('saves what was changed while a save was on its way', async () => {
    // Saving starts at once, so this has to be in place before anything is created.
    service.during = () => rename(studio.getSnapshot().items[0]!.id, 'Two');
    const id = studio.create('One', '');
    await studio.sync();
    expect(storedName(id)).toBe('Two');
    expect(find(id).state).toBe('saved');
  });

  it('always lists the sample, and never saves it', async () => {
    await studio.sync();
    expect(studio.getSnapshot().items).toMatchObject([{ id: 'sample', sample: true }]);
    expect(rename('sample', 'Changed')).toBe(false);
  });
});

describe('without a connection', () => {
  it('keeps the change, says it waits, and saves it later, even after the window was closed', async () => {
    const id = studio.create('Boats', '');
    await studio.sync();
    service.trouble = 'offline';
    rename(id, 'Paper Boats');
    await studio.sync();
    expect(find(id)).toMatchObject({ state: 'offline', data: { name: 'Paper Boats' } });

    const reopened = open(storage);
    expect(find(id, reopened).data.name).toBe('Paper Boats');
    service.trouble = undefined;
    await reopened.sync();
    expect(storedName(id)).toBe('Paper Boats');
    expect(find(id, reopened).state).toBe('saved');
  });

  it('tells an ended sign-in from a lost connection', async () => {
    service.trouble = 'signedOut';
    const id = studio.create('Boats', '');
    await studio.sync();
    expect(find(id).state).toBe('signedOut');
  });

  it('does not mistake its own save for somebody else’s when the answer got lost', async () => {
    const id = studio.create('One', '');
    await studio.sync();
    service.loseAnswer = true;
    rename(id, 'Two');
    await studio.sync();
    expect(storedName(id)).toBe('Two');
    expect(find(id).state).toBe('offline');
    service.trouble = undefined;
    rename(id, 'Three');
    await studio.sync();
    expect(find(id)).toMatchObject({ state: 'saved', data: { name: 'Three' } });
    expect(storedName(id)).toBe('Three');
  });

  it('says when the browser would not keep the change', async () => {
    storage.setItem = () => {
      throw new Error('Full');
    };
    const id = studio.create('Boats', '');
    expect(studio.getSnapshot().safe).toBe(false);
    expect(find(id).data.name).toBe('Boats');
    await studio.sync();
    expect(storedName(id)).toBe('Boats');
    expect(studio.getSnapshot().safe).toBe(true);
  });
});

describe('changed in two places', () => {
  it('overwrites nothing and shows both', async () => {
    const { id } = await changedInTwoPlaces();
    expect(find(id)).toMatchObject({
      state: 'conflict',
      data: { name: 'Mine' },
      conflict: { data: { name: 'Theirs' } },
    });
    await studio.sync();
    expect(storedName(id)).toBe('Theirs');
  });

  it('continues with mine and keeps the other', async () => {
    const { id } = await changedInTwoPlaces();
    studio.resolve(id, 'mine');
    await studio.sync();
    expect(storedName(id)).toBe('Mine');
    expect(service.kept).toEqual(['Theirs']);
    expect(find(id).state).toBe('saved');
  });

  it('continues with the other and keeps mine, even if the connection is gone by then', async () => {
    const { id } = await changedInTwoPlaces();
    service.trouble = 'offline';
    studio.resolve(id, 'theirs');
    await studio.sync();
    expect(find(id).data.name).toBe('Theirs');
    service.trouble = undefined;
    await open(storage).sync();
    expect(storedName(id)).toBe('Theirs');
    expect(service.kept).toEqual(['Mine']);
  });

  it('keeps both as separate cinematics', async () => {
    const { id } = await changedInTwoPlaces();
    studio.resolve(id, 'both');
    await studio.sync();
    const names = [...service.stored.values()].map(({ data }) => data.name);
    expect(names.sort()).toEqual(['Mine (2)', 'Theirs']);
    expect(find(id).state).toBe('saved');
  });

  it('asks again when the other one changed once more before the choice', async () => {
    const { id, phone } = await changedInTwoPlaces();
    rename(id, 'Theirs again', phone);
    await phone.sync();
    studio.resolve(id, 'mine');
    await studio.sync();
    expect(find(id)).toMatchObject({ state: 'conflict', conflict: { data: { name: 'Theirs again' } } });
    expect(storedName(id)).toBe('Theirs again');
  });

  it('asks nothing when both made the same change', async () => {
    const id = studio.create('Boats', '');
    await studio.sync();
    const phone = open();
    await phone.sync();
    rename(id, 'Same');
    rename(id, 'Same', phone);
    await Promise.all([studio.sync(), phone.sync()]);
    expect(find(id).state).toBe('saved');
    expect(find(id, phone).state).toBe('saved');
  });

  it('refuses a change made to something that is not there any more', async () => {
    const id = studio.create('Boats', '');
    const seen = find(id).data;
    rename(id, 'Newer');
    expect(studio.change(id, seen, { ...seen, name: 'Older' })).toBe(false);
    expect(find(id).data.name).toBe('Newer');
  });
});

it('one cinematic that cannot be saved does not hold up the others', async () => {
  const save = service.save.bind(service);
  service.save = async (id, change) => {
    if (change.data.name === 'Bad') throw new ServiceError('failed');
    return save(id, change);
  };
  const bad = studio.create('Bad', '');
  const good = studio.create('Good', '');
  await studio.sync();
  expect(storedName(good)).toBe('Good');
  expect(find(bad).state).toBe('failed');
  expect(studio.getSnapshot()).toMatchObject({ loaded: true, trouble: undefined });
});

describe('two windows on one device', () => {
  it('never shows the old version as saved after the other window saved a new one', async () => {
    const id = studio.create('One', '');
    await studio.sync();
    const second = open(storage);
    await second.sync();
    service.during = () => {
      const change = new Outbox(storage).get(id)!;
      queueMicrotask(() => studio.finishedElsewhere(change));
    };
    rename(id, 'Two', second);
    await second.sync();
    studio.refresh();
    expect(find(id)).toMatchObject({ state: 'saving', data: { name: 'Two' } });

    // Work can go on at once, and is recognised as following the other window's.
    rename(id, 'Three');
    await studio.sync();
    expect(find(id)).toMatchObject({ state: 'saved', data: { name: 'Three' } });
    expect(storedName(id)).toBe('Three');
  });
});

describe('two windows that do not wait for each other', () => {
  it('goes on from its own newer change, not from the other window’s', async () => {
    const id = studio.create('One', '');
    await studio.sync();
    const second = open(storage);
    await second.sync();
    service.during = () => {
      const change = new Outbox(storage).get(id)!;
      queueMicrotask(() => studio.finishedElsewhere(change));
    };
    rename(id, 'Two', second);
    await second.sync();
    studio.refresh();
    // The connection drops right after the save, before the list can be fetched.
    service.list = async () => {
      throw new ServiceError('offline');
    };
    rename(id, 'Three');
    await studio.sync();
    expect(storedName(id)).toBe('Three');
    expect(find(id)).toMatchObject({ state: 'saved', data: { name: 'Three' } });
  });

  it('does not take a late answer for an answer to a newer change', async () => {
    const id = studio.create('One', '');
    await studio.sync();
    const second = open(storage);
    await second.sync();
    let arrive = () => {};
    service.slowAnswer = new Promise((resolve) => (arrive = resolve));
    rename(id, 'Two');
    const late = studio.sync();
    await second.sync();
    rename(id, 'Three', second);
    await second.sync();
    service.trouble = 'failed';
    rename(id, 'Two', second);
    await second.sync();
    service.trouble = undefined;
    arrive();
    await late;
    await second.sync();
    expect(storedName(id)).toBe('Two');
    expect(find(id, second)).toMatchObject({ state: 'saved', data: { name: 'Two' } });
  });
});

describe('when the stored cinematics were put back to an earlier day', () => {
  it('saves a missing one again and shows what is stored', async () => {
    const id = studio.create('One', '');
    await studio.sync();
    rename(id, 'Two');
    await studio.sync();
    service.stored.clear();
    rename(id, 'Three');
    await studio.sync();
    expect(service.stored.get(id)?.rev).toBe(1);
    expect(find(id)).toMatchObject({ state: 'saved', data: { name: 'Three' } });
  });

  it('notices different content under the same number', async () => {
    const id = studio.create('One', '');
    await studio.sync();
    const stored = service.stored.get(id)!;
    const data = { ...stored.data, name: 'Other' };
    service.stored.set(id, { ...stored, data, saveId: 'another save' });
    await studio.sync();
    expect(find(id).data.name).toBe('Other');
  });
});
