// A drawn pattern that stands in for the shape of a sound in the sample, which has no real ones.
// It is used as a mask, so the clip decides the colour.

const WIDTH = 240;
/** The room inside a clip: its height without the borders. */
const HEIGHT = 22;
const STEP = 4;

type Rest = 'middle' | 'bottom';

function pattern(rest: Rest, level: (bar: number) => number): string {
  let path = '';
  for (let bar = 0; bar * STEP < WIDTH; bar += 1) {
    const height = Math.round(level(bar)) * 2;
    if (height > 0) {
      const top = rest === 'middle' ? (HEIGHT - height) / 2 : HEIGHT - height;
      path += `M${bar * STEP} ${top}h2v${height}h-2z`;
    }
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${WIDTH}' height='${HEIGHT}'><path d='${path}'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

// Every formula repeats after 60 bars, so the pattern tiles without a seam.
const wave = (bar: number, times: number) => Math.sin((bar / 60) * Math.PI * 2 * times);

/** Bursts of speech with short pauses. */
export const speechWave = pattern('middle', (bar) =>
  wave(bar, 4) < -0.75 ? 0 : 4.6 + 1.9 * wave(bar, 11) + 1.6 * wave(bar, 7),
);

/** An even, continuous sound. */
export const steadyWave = pattern('bottom', (bar) => 5.4 + 1.6 * wave(bar, 13) + 1.5 * wave(bar, 5));

/** Hits that fade out. */
export const hitWave = pattern('bottom', (bar) => 9 - (bar % 10) * 1.4);
