/** All times are in seconds from the start of the cinematic. */
export interface Span {
  start: number;
  duration: number;
}

/** A picture made elsewhere and brought into the cinematic. Several shots can show the same one. */
export interface Picture {
  /** Stays the same when the picture is replaced, so that its shots show the new one. */
  id: string;
  /** Names the stored file, and a small copy of it where that is worth having. */
  file: string;
  small?: string;
  /** What the file was called. */
  name: string;
  /** In bytes. */
  size: number;
  /** In pixels. */
  width: number;
  height: number;
  /** Milliseconds since 1970. */
  addedAt: number;
  /** The words it was generated with. */
  prompt?: string;
}

/** A sound file brought into the cinematic. */
export interface Sound {
  id: string;
  /** Names the stored file. */
  file: string;
  /** What the file was called. */
  name: string;
  /** In bytes. */
  size: number;
  /** How long all of it is, in seconds. */
  duration: number;
  /** Its shape: how loud each part is, one letter for each, from 0 to z. The parts are equally long. */
  peaks: string;
  /** Milliseconds since 1970. */
  addedAt: number;
}

export interface Chapter extends Span {
  title: string;
}

/** Colours of the drawn placeholder that stands in until a shot has a real picture. */
export interface Palette {
  sky: string;
  haze: string;
  ground: string;
}

export interface Shot extends Span {
  /** Its number, such as "02A". It follows the order, so it changes when shots move. */
  id: string;
  /** Names the shot for good. Missing in cinematics saved before shots could be moved. */
  key?: string;
  title?: string;
  note?: string;
  palette: Palette;
  /** What the picture shows, in words. */
  description?: string;
  /** The `id` of its picture. Missing while it has none. */
  picture?: string;
}

/** One flat colour: a picture that nobody has made yet. */
export const NO_PICTURE: Palette = { sky: '#29292d', haze: '#29292d', ground: '#29292d' };

export const isNotMade = ({ sky, haze, ground }: Palette) => sky === haze && sky === ground;

/** Something that moves with its shot. */
export interface InShot extends Span {
  /** The `key` of that shot. Missing in cinematics saved before shots could be moved. */
  shot?: string;
  /** How far into its shot it would start, had that not become too short. */
  offset?: number;
}

/** One spoken line. It is both a voice clip and a subtitle, so the two can never disagree. */
export interface Line extends InShot {
  speaker: string;
  text: string;
  /** Missing while nobody has said it. */
  voice?: Voice;
}

/** The recording of a line, with what it was of: the line can have become another one since. */
export interface Voice {
  /** The `id` of its sound. */
  sound: string;
  speaker: string;
  text: string;
  /** How far into its file it begins, in seconds. Missing when that is the very start. */
  from?: number;
}

/** Whether the words or the character changed after the voice was made. Words that are only now written down did not. */
export const isOutdated = ({ voice, speaker, text }: Line) =>
  voice !== undefined && (voice.speaker !== speaker || (voice.text !== '' && voice.text !== text));

/** A silence on purpose, with a note of what happens meanwhile. */
export interface Pause extends InShot {
  text: string;
}

export interface SoundClip extends Span {
  name: string;
  /** The `id` of its sound. Missing while it is only written in the script. */
  sound?: string;
  /** How far into its file it begins, in seconds. Missing when that is the very start, and never set on what goes on. */
  from?: number;
}

/** Music or ambience. Each of the two has one track and plays on behind the pictures. */
export interface LongSound extends SoundClip {
  /** The one before it goes on here instead of another one starting. Never set on the first one. */
  continues?: boolean;
}

export type Effect = SoundClip & InShot;

export interface Cinematic {
  name: string;
  description: string;
  duration: number;
  chapters: Chapter[];
  shots: Shot[];
  /** Missing in cinematics that never had one. */
  pictures?: Picture[];
  /** Missing in cinematics that never had one. Only those that something plays. */
  sounds?: Sound[];
  lines: Line[];
  /** Missing in cinematics made before silences could be written down. */
  pauses?: Pause[];
  music: LongSound[];
  ambience: LongSound[];
  effects: Effect[];
}

/** The item playing at `time`. An item covers its start but not its end. */
export function itemAt<T extends Span>(items: readonly T[], time: number): T | undefined {
  return items.find((item) => time >= item.start && time < item.start + item.duration);
}

/** The last item that has begun. For chapters and shots, which follow each other without gaps. */
export function lastStarted<T extends Span>(items: readonly T[], time: number): T | undefined {
  return items.findLast((item) => time >= item.start);
}

/** What goes on has the name and the file of the sound before it, and the first cannot go on. The rest is left as it is. */
export function nameSounds(track: readonly LongSound[]): LongSound[] {
  const named: LongSound[] = [];
  for (const clip of track) {
    const before = named.at(-1);
    const sameAsBefore = before?.name === clip.name && before.sound === clip.sound && clip.from === undefined;
    if (!clip.continues || sameAsBefore) named.push(clip);
    else if (before) {
      const same = { ...clip, name: before.name, sound: before.sound };
      if (!before.sound) delete same.sound;
      delete same.from;
      named.push(same);
    }
    else {
      const first = { ...clip };
      delete first.continues;
      named.push(first);
    }
  }
  return named;
}

/** Music or ambience as it sounds: what goes on is one piece with what was before it. `at` is where it begins in the track. */
export function soundPieces(track: readonly LongSound[]): (SoundClip & { at: number })[] {
  const pieces: (SoundClip & { at: number })[] = [];
  for (const [at, { name, start, duration, sound, from, continues }] of track.entries()) {
    const last = pieces.at(-1);
    if (continues && last) last.duration = start + duration - last.start;
    else pieces.push({ name, start, duration, ...(sound && { sound }), ...(from && { from }), at });
  }
  return pieces;
}

export const newCinematic = (name: string, description: string): Cinematic => ({
  name,
  description,
  duration: 0,
  chapters: [],
  shots: [],
  lines: [],
  music: [],
  ambience: [],
  effects: [],
});
