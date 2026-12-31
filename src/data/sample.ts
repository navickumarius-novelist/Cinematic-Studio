import type { Chapter, Cinematic, Line, Palette, Shot, SoundClip } from './cinematic';

// An invented story: this repository is public, so real scripts stay out of it.

const dusk: Palette = { sky: '#27303f', haze: '#3b4658', ground: '#121821' };
const slate: Palette = { sky: '#2c3140', haze: '#3a3f50', ground: '#14161c' };
const lamp: Palette = { sky: '#3a3226', haze: '#544a3a', ground: '#1c1710' };
const sea: Palette = { sky: '#263638', haze: '#34484a', ground: '#101a1a' };
const dawn: Palette = { sky: '#3d3636', haze: '#5a4c4a', ground: '#1a1616' };

const outline: { title: string; shots: [duration: number, palette: Palette][] }[] = [
  { title: 'The harbour', shots: [[6, dusk], [5, sea], [7, slate], [4, dusk]] },
  { title: 'The lamp', shots: [[5, slate], [6, lamp], [4, dawn], [7, lamp], [6, slate], [4, dusk]] },
  { title: 'The storm', shots: [[5, sea], [4, dusk], [6, sea], [5, slate], [6, sea]] },
  { title: 'Morning', shots: [[7, dawn], [6, sea], [7, dawn]] },
];

const chapters: Chapter[] = [];
const shots: Shot[] = [];
let end = 0;
outline.forEach((chapter, index) => {
  const start = end;
  const number = String(index + 1).padStart(2, '0');
  chapter.shots.forEach(([duration, palette], position) => {
    shots.push({ id: number + String.fromCharCode(65 + position), start: end, duration, palette });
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

export const sampleCinematic: Cinematic = {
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
};
