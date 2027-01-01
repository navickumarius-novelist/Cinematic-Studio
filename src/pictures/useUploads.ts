import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { MAX_NAME } from '../data/check';
import type { Cinematic, Picture } from '../data/cinematic';
import { studio } from '../saving/useStudio';
import { type Goal, bringIn } from './pictures';
import { Refused, inTurn, measure, refusalOf, refusals, send } from './upload';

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
}

const wait = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

/** How often to try to save a picture that is stored, while something else changes the cinematic. */
const TRIES = 20;

/**
 * Pictures on their way into one cinematic. `make` changes it, and gives false when something else
 * was changed first. An upload goes on when the cinematic is left, but not when the studio is closed.
 */
export function useUploads(id: string, data: Cinematic, make: (next: Cinematic) => boolean) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [refused, setRefused] = useState<Refusal[]>([]);
  const jobs = useRef(new Map<string, Job>());
  const latest = useRef<{ data: Cinematic; make: typeof make }>(undefined);
  useLayoutEffect(() => {
    latest.current = { data, make };
    return () => {
      latest.current = undefined;
    };
  });

  const busy = uploads.length > 0;
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  const update = (key: string, change: Partial<Upload>) =>
    setUploads((now) => now.map((one) => (one.id === key ? { ...one, ...change } : one)));
  const finish = (upload: Upload) => {
    jobs.current.delete(upload.id);
    URL.revokeObjectURL(upload.preview);
    setUploads((now) => now.filter((one) => one.id !== upload.id));
  };
  const refuse = (name: string, why: string) => setRefused((now) => [...now, { name, why }]);

  /** Puts the picture into the cinematic as it is by now, here or wherever it was left. */
  const land = async (picture: Picture, goal: Goal): Promise<boolean> => {
    for (let tries = 0; tries < TRIES; tries++) {
      if (latest.current) {
        if (latest.current.make(bringIn(latest.current.data, picture, goal))) return true;
      } else {
        const left = studio.getSnapshot().items.find((item) => item.id === id);
        if (!left) return false;
        if (studio.change(id, left.data, bringIn(left.data, picture, goal))) return true;
      }
      await wait(50);
    }
    return false;
  };

  const run = async (upload: Upload, job: Job) => {
    const { file, picture } = job;
    try {
      if (!job.measured) {
        try {
          const { small, ...size } = await measure(file);
          Object.assign(picture, size, small && { small: crypto.randomUUID() });
          job.small = small;
          job.measured = true;
        } catch {
          throw new Refused(refusals.damaged);
        }
      }
      const { small } = job;
      const before = small?.size ?? 0;
      const sent = (bytes: number) => update(upload.id, { progress: bytes / (before + file.size) });
      if (small && picture.small) await send(picture.small, small, sent);
      await send(picture.file, file, (bytes) => sent(before + bytes));
      if (!(await land({ ...picture, addedAt: Date.now() }, upload))) throw new Error('The cinematic kept changing');
      finish(upload);
    } catch (error) {
      if (error instanceof Refused) {
        refuse(upload.name, error.message);
        finish(upload);
      } else {
        update(upload.id, { failed: true });
      }
    }
  };
  const start = (upload: Upload) => {
    const job = jobs.current.get(upload.id);
    if (job) void inTurn(() => run(upload, job));
  };

  return {
    uploads,
    refused,
    /** Takes files from this device. Those that are no good are named, and the rest still go in. */
    async upload(files: readonly File[], goal: Goal = {}) {
      setRefused([]);
      for (const file of files) {
        const why = await refusalOf(file);
        if (why) {
          refuse(file.name, why);
          continue;
        }
        const name = file.name.slice(0, MAX_NAME);
        const picture = { id: crypto.randomUUID(), file: crypto.randomUUID(), name, size: file.size };
        const added: Upload = { ...goal, id: picture.id, name, preview: URL.createObjectURL(file), progress: 0, failed: false };
        jobs.current.set(added.id, { file, measured: false, picture: { ...picture, width: 0, height: 0, addedAt: 0 } });
        setUploads((now) => [added, ...now]);
        start(added);
      }
    },
    retry(upload: Upload) {
      const again = { ...upload, failed: false, progress: 0 };
      update(upload.id, again);
      start(again);
    },
    /** Gives up on one that did not upload. */
    discard: finish,
    dismiss: () => setRefused([]),
  };
}

export type Uploads = ReturnType<typeof useUploads>;
