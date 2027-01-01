import { complete } from './belonging';
import type { Chapter, Cinematic, Line, Palette, Shot, SoundClip } from './cinematic';

// An invented story: this repository is public, so real scripts stay out of it.

const dusk: Palette = { sky: '#27303f', haze: '#3b4658', ground: '#121821' };
const slate: Palette = { sky: '#2c3140', haze: '#3a3f50', ground: '#14161c' };
const lamp: Palette = { sky: '#3a3226', haze: '#544a3a', ground: '#1c1710' };
const sea: Palette = { sky: '#263638', haze: '#34484a', ground: '#101a1a' };
const dawn: Palette = { sky: '#3d3636', haze: '#5a4c4a', ground: '#1a1616' };

const outline: {
  title: string;
  shots: [duration: number, palette: Palette, title: string, description: string][];
}[] = [
  {
    title: 'The harbour',
    shots: [
      [6, dusk, 'Empty harbour', 'An empty harbour at dusk. One lamp burns at the top of the lighthouse.'],
      [5, sea, 'Lamp from below', 'The lamp from below, its light sweeping over dark water.'],
      [7, slate, 'Ona at the stairs', 'Ona stands at the foot of the lighthouse stairs.'],
      [4, dusk, 'The keeper', 'The keeper leans over the railing with a lantern.'],
    ],
  },
  {
    title: 'The lamp',
    shots: [
      [5, slate, 'Lamp room', 'The lamp room. Glass on every side, the sea beyond it.'],
      [6, lamp, 'Turning the lamp', 'The keeper turns the lamp by hand, his face half lit.'],
      [4, dawn, 'Empty sea', 'Ona looks out at the empty sea.'],
      [7, lamp, 'At the flame', 'The two of them on either side of the flame.'],
      [6, slate, 'Trimming the wick', 'Ona trims the wick while the keeper watches.'],
      [4, dusk, 'From far away', 'The lighthouse from far away, small and bright.'],
    ],
  },
  {
    title: 'The storm',
    shots: [
      [5, sea, 'Black clouds', 'Black clouds roll in over the harbour.'],
      [4, dusk, 'Tiny boat', 'A tiny boat between two waves.'],
      [6, sea, 'Holding the lamp', 'The keeper and Ona hold the lamp against the wind.'],
      [5, slate, 'Rain on the glass', 'Rain on the glass, the beam behind it.'],
      [6, sea, 'Beam finds the boat', 'The beam finds the boat.'],
    ],
  },
  {
    title: 'Morning',
    shots: [
      [7, dawn, 'Boat on the sand', 'A small boat on the sand in the first light.'],
      [6, sea, 'Down to the shore', 'Ona and the keeper walk down to the shore.'],
      [7, dawn, 'Still lit', 'The lamp, still lit in daylight.'],
    ],
  },
];

const chapters: Chapter[] = [];
const shots: Shot[] = [];
let end = 0;
outline.forEach((chapter, index) => {
  const start = end;
  const number = String(index + 1).padStart(2, '0');
  chapter.shots.forEach(([duration, palette, title, description], position) => {
    const id = number + String.fromCharCode(65 + position);
    shots.push({ id, start: end, duration, palette, title, description });
    end += duration;
  });
  chapters.push({ title: chapter.title, start, duration: end - start });
});

const line = (start: number, duration: number, speaker: string, text: string): Line => ({
  start,
  duration,
  speaker,
  text,
});
const sound = (start: number, duration: number, name: string): SoundClip => ({
  start,
  duration,
  name,
});

export const sampleCinematic: Cinematic = complete({
  name: 'The Last Lamp',
  description: 'A girl climbs to the only lamp still lit in an empty harbour.',
  duration: end,
  chapters,
  shots,
  lines: [
    line(1, 5, 'Narrator', 'The harbour had been quiet for years.'),
    line(8, 4.5, 'Narrator', 'Only one lamp was still lit every night.'),
    line(14, 2.5, 'Ona', 'Is anybody up there?'),
    line(18, 3, 'Keeper', 'Mind the third step.'),
    line(23, 4, 'Ona', 'Why do you keep it burning?'),
    line(28.5, 5, 'Keeper', 'Because somebody might be looking for it.'),
    line(35, 3, 'Ona', 'Nobody has come in years.'),
    line(39.5, 5, 'Keeper', 'Then tonight would be a poor night to stop.'),
    line(47, 5.5, 'Narrator', 'She stayed, and learned to trim the wick.'),
    line(55, 4, 'Narrator', 'The storm came in before midnight.'),
    line(61, 2.5, 'Ona', 'There, on the water!'),
    line(65, 3, 'Keeper', 'Hold the light steady.'),
    line(71, 6, 'Narrator', 'For an hour, neither of them said a word.'),
    line(82, 5, 'Narrator', 'By morning a small boat lay on the sand.'),
    line(89, 3, 'Ona', 'Somebody was looking.'),
    line(94, 4, 'Keeper', 'Somebody usually is.'),
  ],
  music: [sound(0, 40, 'Harbour theme'), sound(40.5, 39, 'Storm theme'), sound(80, 20, 'Morning theme')],
  ambience: [sound(0, 22, 'Calm sea'), sound(22.5, 31, 'Lamp room'), sound(54, 26, 'Wind and rain'), sound(80.5, 19.5, 'Gulls')],
  effects: [sound(12, 2, 'Knock'), sound(20.5, 3, 'Stairs'), sound(33, 2, 'Match'), sound(57.5, 3, 'Thunder'), sound(69, 3, 'Thunder'), sound(87, 2.5, 'Oars')],
});
