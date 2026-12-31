import { describe, expect, it } from 'vitest';

import { seek, tick, toggle } from './clock';
import { followPlayhead } from './follow';

describe('clock', () => {
  it('stops at the end', () => {
    expect(tick({ time: 9.9, playing: true }, 0.5, 10)).toEqual({ time: 10, playing: false });
  });

  it('starts again from the beginning after the end', () => {
    expect(toggle({ time: 10, playing: false }, 10)).toEqual({ time: 0, playing: true });
  });

  it('pauses and goes on from the same place', () => {
    expect(toggle({ time: 4, playing: true }, 10)).toEqual({ time: 4, playing: false });
    expect(toggle({ time: 4, playing: false }, 10)).toEqual({ time: 4, playing: true });
  });

  it('stays inside the cinematic and keeps playing when moved', () => {
    expect(seek({ time: 4, playing: true }, -3, 10)).toEqual({ time: 0, playing: true });
    expect(seek({ time: 4, playing: true }, 99, 10)).toEqual({ time: 10, playing: false });
  });
});

describe('following the playhead', () => {
  const view = { scale: 10, scrollLeft: 100, width: 100 }; // shows 10 s to 20 s

  it('stays put while the playhead is in sight', () => {
    expect(followPlayhead({ ...view, from: 14, to: 15, playing: true })).toBeUndefined();
  });

  it('scrolls when the playhead runs out of the view', () => {
    expect(followPlayhead({ ...view, from: 20.1, to: 20.2, playing: true })).toBe(182);
  });

  it('leaves the view alone when the user has scrolled away during playback', () => {
    expect(followPlayhead({ ...view, from: 40, to: 40.02, playing: true })).toBeUndefined();
  });

  it('goes to the playhead when somebody moves it', () => {
    expect(followPlayhead({ ...view, from: 40, to: 50, playing: true })).toBe(480);
    expect(followPlayhead({ ...view, from: 1, to: 1.1, playing: false })).toBe(0);
  });
});
