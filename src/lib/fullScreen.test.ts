import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { toggleFullScreen } from './fullScreen';

/** Like a browser: what was full screen before comes back when the next one is left. */
const shown: Element[] = [];
const element = () => {
  const self = { requestFullscreen: async () => void shown.push(self) } as unknown as Element;
  return self;
};

beforeEach(() => {
  shown.length = 0;
  vi.stubGlobal('document', {
    get fullscreenElement() {
      return shown.at(-1) ?? null;
    },
    exitFullscreen: async () => void shown.pop(),
  });
});
afterEach(() => vi.unstubAllGlobals());

it('stays as it is when the browser refuses', async () => {
  const refusing = { requestFullscreen: () => Promise.reject(new TypeError('No')) };
  toggleFullScreen(refusing as unknown as Element);
  await Promise.resolve();
  expect(document.fullscreenElement).toBeNull();
});

it('opens the picture from a studio that is full screen, and returns to it', () => {
  const studio = element();
  const picture = element();
  toggleFullScreen(studio);
  toggleFullScreen(picture);
  expect(document.fullscreenElement).toBe(picture);
  toggleFullScreen(picture);
  expect(document.fullscreenElement).toBe(studio);
  toggleFullScreen(studio);
  expect(document.fullscreenElement).toBeNull();
});
