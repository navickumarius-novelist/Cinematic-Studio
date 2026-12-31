// A drawn pattern that stands in for the shape of the sound until clips have real audio.

const WIDTH = 240;
const HEIGHT = 18;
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
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${WIDTH}' height='${HEIGHT}' fill='#121214' fill-opacity='.32'><path d='${path}'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

// Every formula repeats after 60 bars, so the pattern tiles without a seam.
const wave = (bar: number, times: number) => Math.sin((bar / 60) * Math.PI * 2 * times);

/** Bursts of speech with short pauses. */
export const speechWave = pattern('middle', (bar) =>
  wave(bar, 4) < -0.75 ? 0 : 3.4 + 1.4 * wave(bar, 11) + 1.2 * wave(bar, 7),
);

/** An even, continuous sound. */
export const steadyWave = pattern('bottom', (bar) => 4 + 1.2 * wave(bar, 13) + 1.1 * wave(bar, 5));

/** Hits that fade out. */
export const hitWave = pattern('bottom', (bar) => 7 - (bar % 10) * 1.1);
