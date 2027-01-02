import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Mixer } from './mixer';
import type { Cue } from './sounds';

/** A browser's sound that only notes what it is told, with a clock moved by hand. */
function fakeContext(state = 'running') {
  const started: { when: number; offset: number; length: number; stopped?: number }[] = [];
  const param = () => ({
    value: 1,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });
  const context = {
    state,
    currentTime: 10,
    outputLatency: 0,
    destination: {},
    resume: () => Promise.resolve(),
    createGain: () => ({ gain: param(), context, connect: (to: unknown) => to }),
    createBufferSource() {
      let own: (typeof started)[number];
      return {
        connect: (to: unknown) => to,
        start(when: number, offset: number, length: number) {
          started.push((own = { when, offset, length }));
        },
        stop: (when: number) => (own.stopped = when),
      };
    },
  };
  return { context, started };
}

const buffer = (duration: number, length = 1000) => ({ duration, length, numberOfChannels: 2 }) as AudioBuffer;
const cue = (file: string, start: number, duration: number, from = 0): Cue => ({
  key: `${file} ${start}`,
  file,
  start,
  duration,
  from,
});

function setUp(cues: Cue[], open = (file: string) => Promise.resolve(buffer(Number(file.split(' ')[1] ?? 100)))) {
  const { context, started } = fakeContext();
  const failed = vi.fn();
  const cut = vi.fn();
  const opened = vi.fn(open);
  const mixer = new Mixer({ onFailed: failed, onCut: cut }, { context: () => context as unknown as AudioContext, open: opened });
  mixer.set(cues);
  /** Lets time pass, for the clock of the sound as well. */
  const pass = async (seconds: number) => {
    for (let left = seconds; left > 0.001; left -= 0.25) {
      context.currentTime += Math.min(0.25, left);
      await vi.advanceTimersByTimeAsync(Math.min(0.25, left) * 1000);
    }
  };
  const settle = () => vi.advanceTimersByTimeAsync(0);
  return { mixer, context, started, failed, cut, opened, pass, settle };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('starts all sounds on one clock, those in the middle from their middle', async () => {
  const { mixer, started, settle } = setUp([cue('music', 0, 60), cue('voice', 12, 3), cue('over', 2, 3)]);
  mixer.start(10);
  await settle();
  const [music, voice] = started;
  expect(started).toHaveLength(2);
  expect(music).toMatchObject({ offset: 10, length: 50 });
  expect(voice).toMatchObject({ offset: 0, length: 3 });
  expect(voice!.when - music!.when).toBeCloseTo(2);
});

it('gives the picture the time that is heard, also through late headphones, and never goes back', async () => {
  const { mixer, context, settle } = setUp([cue('music', 0, 60)]);
  mixer.start(10);
  await settle();
  context.currentTime += 3.02;
  expect(mixer.position()).toBeCloseTo(13);
  context.outputLatency = 0.2;
  expect(mixer.position()).toBeCloseTo(13);
  context.currentTime += 1;
  expect(mixer.position()).toBeCloseTo(13.8);
});

it('goes silent at once when it stops, and begins again from another place', async () => {
  const { mixer, started, settle } = setUp([cue('music', 0, 60), cue('later', 12, 3)]);
  mixer.start(10);
  await settle();
  mixer.stop();
  expect(started.every(({ stopped }) => stopped! < 10.1)).toBe(true);
  expect(mixer.position()).toBeUndefined();
  mixer.start(30);
  await settle();
  expect(started[2]!.offset).toBeCloseTo(30);
  expect(started[2]!.length).toBeCloseTo(30);
});

it('hands over each sound once, when its time comes near', async () => {
  const { mixer, started, pass, settle } = setUp([cue('a', 0, 3), cue('b', 20, 3)]);
  mixer.start(0);
  await settle();
  expect(started).toHaveLength(1);
  await pass(14);
  expect(started).toHaveLength(1);
  await pass(4);
  expect(started).toHaveLength(2);
  expect(started[1]!.when).toBeCloseTo(started[0]!.when + 20);
});

it('waits for what is heard right away, and the clock waits with it', async () => {
  let arrive: (sound: AudioBuffer) => void = () => undefined;
  const { mixer, started, pass } = setUp([cue('slow', 0, 60)], () => new Promise((done) => (arrive = done)));
  mixer.start(5);
  await pass(2);
  expect(mixer.position()).toBe(5);
  arrive(buffer(60));
  await pass(1);
  expect(started).toMatchObject([{ offset: 5 }]);
  expect(mixer.position()).toBeGreaterThan(5);
});

it('does not wait for ever, and what arrives late joins in at the right place', async () => {
  let arrive: (sound: AudioBuffer) => void = () => undefined;
  const { mixer, started, pass, context } = setUp([cue('slow', 0, 60)], () => new Promise((done) => (arrive = done)));
  mixer.start(0);
  await pass(8);
  const heard = mixer.position()!;
  expect(heard).toBeGreaterThan(1);
  arrive(buffer(60));
  await pass(0.25);
  const { when, offset } = started[0]!;
  // At the moment it begins, the clock stands just there.
  expect(mixer.position()! + when - context.currentTime).toBeCloseTo(offset);
});

it('forgets a start that was stopped while it waited', async () => {
  let arrive: (sound: AudioBuffer) => void = () => undefined;
  const { mixer, started, settle } = setUp([cue('slow', 0, 60)], () => new Promise((done) => (arrive = done)));
  mixer.start(5);
  mixer.stop();
  arrive(buffer(60));
  await settle();
  expect(started).toHaveLength(0);
  expect(mixer.position()).toBeUndefined();
});

it('changes one sound without interrupting the others', async () => {
  const music = cue('music', 0, 60);
  const { mixer, started, settle } = setUp([music, cue('voice', 0, 10)]);
  mixer.start(0);
  await settle();
  mixer.set([music, cue('effect', 1, 2)]);
  await settle();
  expect(started.map(({ stopped }) => stopped !== undefined)).toEqual([false, true, false]);
});

it('says once that a file cannot be opened, plays the rest, and tries it again the next time', async () => {
  const { mixer, started, failed, opened, pass } = setUp([cue('bad', 0, 9), cue('good', 0, 9)], (file) =>
    file === 'bad' ? Promise.reject(new Error('gone')) : Promise.resolve(buffer(9)),
  );
  mixer.prepare(0);
  await pass(1);
  expect(failed).not.toHaveBeenCalled();
  mixer.start(0);
  await pass(3);
  expect(started).toHaveLength(1);
  expect(failed.mock.calls).toEqual([['bad']]);
  mixer.start(0);
  await pass(1);
  expect(opened.mock.calls.filter(([file]) => file === 'bad')).toHaveLength(3);
});

it('leaves the clock to the picture where nothing can be heard', async () => {
  const { context } = fakeContext('suspended');
  const ways = { context: () => context as unknown as AudioContext, open: () => Promise.resolve(buffer(9)) };
  const mixer = new Mixer(undefined, ways);
  mixer.start(0);
  expect(mixer.position()).toBeUndefined();
  mixer.set([cue('a', 0, 9)]);
  mixer.start(0);
  await vi.advanceTimersByTimeAsync(0);
  expect(mixer.position()).toBeUndefined();
});

it('closes sounds that are far away when many are open', async () => {
  const big = 30_000_000;
  const cues = [0, 100, 200].map((start) => cue(`file${start}`, start, 50));
  const { mixer, opened, settle } = setUp(cues, () => Promise.resolve(buffer(50, big)));
  for (const time of [0, 100, 200, 0]) {
    mixer.prepare(time);
    await settle();
  }
  expect(opened.mock.calls.map(([file]) => file)).toEqual(['file0', 'file100', 'file200', 'file0']);
});

it('stops when the device takes the sound away, so that the picture does not hang', async () => {
  const { mixer, context, cut, pass } = setUp([cue('music', 0, 60)]);
  mixer.start(0);
  await pass(1);
  context.state = 'interrupted';
  await pass(1);
  expect(cut).toHaveBeenCalledOnce();
  expect(mixer.position()).toBeUndefined();
});

it('begins a trimmed sound where it was trimmed, also from its middle', async () => {
  const { mixer, started, settle } = setUp([cue('a', 0, 5, 3), cue('b 9', 1, 10, 7)]);
  mixer.start(2);
  await settle();
  expect(started.map(({ offset, length }) => [Math.round(offset * 10) / 10, Math.round(length * 10) / 10])).toEqual([[5, 3], [8, 1]]);
});
