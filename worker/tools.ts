import type { Cinematic } from '../src/data/cinematic';
import type { Stored } from '../src/saving/messages';
import { formatClock } from '../src/lib/time';
import { sameContent } from '../src/saving/studio';
import {
  type Removals,
  type RowChanges,
  START,
  type ShotChanges,
  changeRows,
  changeShots,
  removeParts,
} from '../src/story/change';
import { Refused, type Shape, checkShape, fields } from '../src/story/shape';
import {
  type Story,
  type ToldChapter,
  briefly,
  chapterTitle,
  checked,
  chaptersShape,
  entriesOf,
  fromStory,
  nameShape,
  oneLine,
  refOf,
  rowWords,
  rowsShape,
  shotLength,
  shotRef,
  shotWords,
  shotsShape,
  summaryShape,
  toStory,
  withRefs,
  withoutRefs,
} from '../src/story/story';
import { type Picture, type Shot, type Sound } from '../src/data/cinematic';
import { MAX_NAME } from '../src/data/check';
import { pictureSize, pictureType, soundType } from '../src/data/files';
import { soundLength } from '../src/data/soundLength';
import { freeName, named } from '../src/pictures/names';
import { MAX_PROMPT, bringIn, pictureOf, putInShot, setPrompt } from '../src/pictures/pictures';
import { goesOn } from '../src/script/script';
import { bringInSound, goalOf, targetOfEntry } from '../src/sounds/sounds';
import { type Database, listSummaries, read, save } from './database';
import { type FileIs, fetchFile, notArrived } from './fetchFile';
import { type FileStore, keepFile } from './files';
import { MAX_BYTES, sizeOf } from './http';
import { CLOSE_LOOK, GLIMPSE, type Images, SMALL, shrink } from './shrink';

/** Everything the tools work with. */
export interface Studio extends FileStore {
  images: Images;
}

/** A picture to look at, in base64. */
interface Glimpse {
  data: string;
  mimeType: string;
}

/** An answer with pictures. */
class Seen {
  constructor(
    readonly told: unknown,
    readonly images: Glimpse[],
  ) {}
}

/** What an assistant can do. Deleting a cinematic is left out on purpose. */
interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Shape;
  annotations: Record<'readOnlyHint' | 'destructiveHint' | 'idempotentHint' | 'openWorldHint', boolean>;
  /** What only some assistants read. */
  _meta?: Record<string, unknown>;
  /** Looks at what was sent before its shape is checked. */
  prepare?: (given: unknown) => unknown;
  run: (given: never, db: Database, now: number, studio: Studio) => Promise<unknown>;
}

export const instructions = `Cinematic Studio keeps cinematics: stories told with pictures, voices, music and sound on one timeline. Here you write and edit the story in words, and put pictures and sounds from the chat into it. Neither pictures nor cinematics can be deleted.

A cinematic has chapters. A chapter has shots, and each shot is one picture. Under a shot stand the rows of the script, in order: spoken lines, pauses, music, ambience and effects. The studio works out all timing from the words.

To write a new story, send all of it with create_cinematic in one call. To change one, call read_cinematic first, then send the "revision" you read with the change, and put as many changes as you can into one call. Every change answers with the new revision, which the next change needs, the shots of each chapter in order, and in full only the shots that changed. There is no need to read again after it.

Things are called by names such as "c2" (chapter), "s5" (shot) and "s5.3" (row). A shot keeps its name when it moves. Chapters and the rows under a shot are counted again after each change. Under a shot that is not in the answer, the rows kept their names. The number of a shot is only its place: "02A" is the first shot of the second chapter.

Music and ambience belong to the shot they stand under, like everything else there. One that continues goes on from whatever comes before it of its kind.

A shot without "picture" still waits for its picture. Only when the person asks for pictures, make them from the descriptions of the shots, in a wide 16:9 format and in one style, and put each in with put_picture, one at a time.

To check or redo pictures, take them one by one: look at one alone with look_at_pictures, say what is wrong, make a new one from its prompt with that corrected, and put it with put_picture into every shot that shows the old one. Go on with the next until all that the person asked for are done. If you cannot see a picture, say so and do not guess what is in it.

A row without "sound" is silent, and a voice marked "outdated" was recorded for other words or another speaker. When the person attaches sound files, put each onto its row with put_sound, one at a time. Tell which line a recording belongs to by what is said in it or by the name of its file, and ask the person when neither makes it clear.

Write story text in the language the person is using for the story.`;

/** More in one call would take the saving service too long. */
const MAX_CHANGES = 50;

const ref = (description: string): Shape => ({ type: 'string', minLength: 1, maxLength: 60, description });
const list = (description: string, items: Shape): Shape => ({
  type: 'array',
  minItems: 1,
  maxItems: MAX_CHANGES,
  description,
  items,
});
const cinematic: Shape = {
  type: 'string',
  minLength: 1,
  maxLength: 60,
  description: 'The id of the cinematic, from list_cinematics.',
};
const revision: Shape = {
  type: 'integer',
  minimum: 1,
  description: 'The revision this change is made to, from the latest answer about this cinematic.',
};
const edits = (changes: Record<string, Shape>, needed: string[] = []) =>
  fields({ cinematic, revision, ...changes }, ['cinematic', 'revision', ...needed]);

const row = ref('A row, such as "s5.3".');
const shot = ref('A shot, such as "s5".');
const chapter = ref('A chapter, such as "c2".');
const afterRow = ref('A row to go right below, such as "s5.3", or a shot, such as "s5", to go first under it.');
const afterShot = ref('A shot to go right after, such as "s5", or a chapter, such as "c2", to go first in it.');
const afterChapter = ref(`A chapter to go right after, such as "c2", or "${START}" to go before all others.`);

const reads = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const adds = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const takesAway = { ...adds, destructiveHint: true };

async function find(db: Database, id: string): Promise<Stored> {
  const stored = await read(db, id);
  if (!stored) throw new Refused(`There is no cinematic "${id}". Call list_cinematics for the ids.`);
  return stored;
}

/** Which shots each chapter has, in order, and nothing of what is in them. */
const outline = (chapters: readonly ToldChapter[]) =>
  chapters.map(({ chapter, title, shots }) => ({ chapter, title, shots: shots.map(({ shot }) => shot) }));

/** What is said about each shot, without its number: that follows from the order, which `outline` tells. */
const shotsOf = (cinematic: Cinematic) =>
  toStory(withRefs(cinematic)).flatMap(({ shots }) =>
    shots.map((told) => ({ told, said: JSON.stringify({ ...told, number: undefined }) })),
  );

const facts = ({ id, rev, data }: Stored) => ({
  cinematic: id,
  revision: rev,
  name: data.name,
  length: formatClock(data.duration),
});

async function store(db: Database, id: string, baseRev: number, data: Cinematic, now: number) {
  if (sizeOf(JSON.stringify(data)) > MAX_BYTES) {
    throw new Refused('The cinematic would be too large to save. Split the story into several cinematics.');
  }
  // What an assistant replaces is always kept, so that every one of its changes can be taken back.
  return save(db, id, { baseRev, saveId: crypto.randomUUID(), data, keepReplaced: true }, now);
}

const unknownPicture = (picture: string): never => {
  throw new Refused(`There is no picture "${picture}". Read the cinematic for those it has now.`);
};

const changedMeanwhile = () =>
  new Refused(
    'Nothing was saved: this cinematic has been changed since you read it. Call read_cinematic again, and make the change to what it says now.',
  );

interface Edit {
  cinematic: string;
  revision: number;
}

/** Changes a cinematic, but only the version that the assistant has read. */
async function edit(db: Database, { cinematic: id, revision }: Edit, now: number, work: (data: Cinematic) => Cinematic) {
  const stored = await find(db, id);
  if (stored.rev !== revision) throw changedMeanwhile();
  const data = work(stored.data);
  // An older cinematic gets more details with any change, and those alone are not one.
  if (sameContent(data, withoutRefs(withRefs(stored.data)))) return { ...facts(stored), saved: 'Nothing to save: it already was like this.' };
  const saved = await store(db, id, revision, data, now);
  if (!saved) throw changedMeanwhile();
  // Only what is different now: the rest the assistant has read already.
  const before = new Set(shotsOf(stored.data).map(({ said }) => said));
  return {
    ...facts(saved),
    chapters: outline(toStory(withRefs(data))),
    changed_shots: shotsOf(data).flatMap(({ told, said }) => (before.has(said) ? [] : [told])),
  };
}

const needsSome = (given: object) => {
  if (Object.keys(given).length === 0) throw new Refused('Nothing to change: send at least one list of changes.');
};

const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;

/** In bytes. */
const ENDS = 512 * 1024;

/**
 * The name of a file made from what is in it, so that the same picture sent again is not stored
 * twice. Its size, beginning and end are enough to tell: all of a large one would take the service
 * more time than it has.
 */
async function nameOf(content: ArrayBuffer): Promise<string> {
  const parts = [new TextEncoder().encode(`${content.byteLength} `), content.slice(0, ENDS), content.slice(-ENDS)];
  const told = await new Blob(parts).arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', told)).slice(0, 16);
  const text = [...hash].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return text.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

interface ChatFile {
  download_url: string;
  file_id: string;
  file_name?: string;
}

/** A file below this is small enough by itself. In bytes. */
const WORTH_IT = 150 * 1024;

/** Stores a small copy, so that a long script does not load every picture whole. Gives its name. */
async function keepSmall(studio: Studio, content: ArrayBuffer, now: number): Promise<{ small?: string }> {
  if (content.byteLength < WORTH_IT) return {};
  try {
    const small = await shrink(studio.images, new Blob([content]).stream(), SMALL);
    if (!small || small.byteLength >= content.byteLength) return {};
    const name = await nameOf(small);
    return (await keepFile(studio, name, small, now)) === 'kept' ? { small: name } : {};
  } catch (error) {
    // The picture itself is stored by now, and works without one.
    console.error('A small copy was not stored', error);
    return {};
  }
}

/** In parts, because a call takes only so many letters. */
function toBase64(content: ArrayBuffer): string {
  const bytes = new Uint8Array(content);
  let text = '';
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return btoa(text);
}

/** How much of a prompt is told with several pictures, in letters. Some are pages long. */
const MAX_TOLD = 600;

/** A picture for an assistant to see. The stored small copy does when no other can be made. */
async function glimpseOf({ bucket, images }: Studio, { file, small }: Picture, close: boolean): Promise<Glimpse | undefined> {
  const how = close ? CLOSE_LOOK : GLIMPSE;
  const stored = await bucket.get(close ? file : (small ?? file));
  const made = stored && (await shrink(images, stored.body, how));
  if (made) return { data: toBase64(made), mimeType: how.format };
  const copy = small === undefined ? null : await bucket.get(small);
  const mimeType = copy?.httpMetadata?.contentType;
  return copy && mimeType ? { data: toBase64(await new Response(copy.body).arrayBuffer()), mimeType } : undefined;
}

async function keepOrRefuse(studio: Studio, name: string, content: ArrayBuffer, is: FileIs, now: number) {
  const kept = await keepFile(studio, name, content, now);
  if (kept === 'full') throw new Refused(`The room for pictures and sound is full, so the ${is} was not stored. Tell the person.`);
  if (kept !== 'kept') throw new Error(`A ${is} was not stored: ${kept}`);
}

/** Fetches a picture out of the chat and stores it. */
async function takePicture(studio: Studio, file: ChatFile, shot: Shot, taken: readonly Picture[], now: number): Promise<Picture> {
  const content = await fetchFile(file.download_url, 'picture');
  const bytes = new Uint8Array(content);
  const type = pictureType(bytes);
  const size = pictureSize(bytes);
  if (!type || !size) throw new Refused('This is not a picture that the studio can open. It takes JPG, PNG and WebP.');
  const stored = await nameOf(content);
  const same = taken.find((one) => one.file === stored);
  if (same) return same;
  await keepOrRefuse(studio, stored, content, 'picture', now);
  const given = oneLine(file.file_name ?? '').slice(0, MAX_NAME);
  const name = given || `${shot.title || shot.id}.${extensions[type]}`.slice(-MAX_NAME);
  return {
    id: crypto.randomUUID(),
    file: stored,
    ...(await keepSmall(studio, content, now)),
    name: named(taken, name).length > 0 ? freeName(name, taken.map((one) => one.name)) : name,
    size: content.byteLength,
    ...size,
    addedAt: now,
  };
}

const soundExtensions = { 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' } as const;

/** The same for a sound. Its shape is left out: only a browser can open a sound, and draws it then. */
async function takeSound(studio: Studio, file: ChatFile, now: number): Promise<Sound> {
  const content = await fetchFile(file.download_url, 'sound');
  const bytes = new Uint8Array(content);
  const type = soundType(bytes);
  if (!type) throw new Refused('This is not a sound that the studio can open. It takes MP3, WAV, M4A and OGG.');
  const duration = soundLength(bytes);
  if (!duration) throw new Refused('This sound does not tell how long it is, and may be damaged. Tell the person to add it in the studio.');
  // Long recordings can be equally long and silent at both ends, so only one that is read whole is told from others by its content.
  const stored = content.byteLength <= 2 * ENDS ? await nameOf(content) : crypto.randomUUID();
  await keepOrRefuse(studio, stored, content, 'sound', now);
  const given = oneLine(file.file_name ?? '').slice(0, MAX_NAME);
  // Not after its row: a row that is called like its file is renamed with the next one.
  const name = given || `Sound from the chat.${soundExtensions[type]}`;
  return { id: crypto.randomUUID(), file: stored, name, size: content.byteLength, duration, peaks: '', addedAt: now };
}

interface PutSound extends Edit {
  row: string;
  file?: ChatFile;
}

interface PutPicture extends Edit {
  shot: string;
  file?: ChatFile;
  picture?: string;
  prompt?: string;
}

const isText = (value: unknown) => typeof value === 'string';

/** A file comes with more about it than is needed, or as a mere path when handing it over failed. */
const prepareFile = (is: FileIs) => (given: unknown): unknown => {
  if (typeof given !== 'object' || given === null || !('file' in given)) return given;
  const { file, ...rest } = given;
  // With a picture that is there already, no file is a fair way to say so.
  if (file === null && 'picture' in rest) return rest;
  const { download_url, file_id, mime_type, file_name } = (file ?? {}) as Record<string, unknown>;
  if (!isText(download_url)) throw notArrived(is);
  const known = Object.entries({ file_id, mime_type, file_name }).filter(([, value]) => isText(value));
  return { ...given, file: { download_url, file_id: '', ...Object.fromEntries(known) } };
};

/** A file of the chat, in the very form that ChatGPT asks for. */
const chatFile = (description: string): Shape => ({
  type: 'object',
  description,
  properties: {
    download_url: { type: 'string' },
    file_id: { type: 'string' },
    mime_type: { type: 'string' },
    file_name: { type: 'string' },
  },
  required: ['download_url', 'file_id'],
});

const all: Tool[] = [
  {
    name: 'list_cinematics',
    title: 'List cinematics',
    description: 'Lists all cinematics in the studio, the last changed first: id, name, description, length and number of shots.',
    inputSchema: fields({}),
    annotations: reads,
    run: async (_: object, db) => ({
      cinematics: (await listSummaries(db)).map(({ id, name, description, duration, shots, changedAt }) => ({
        cinematic: id,
        name,
        description,
        length: formatClock(duration),
        shots,
        changed: new Date(changedAt).toISOString(),
      })),
    }),
  },
  {
    name: 'read_cinematic',
    title: 'Read a cinematic',
    description:
      'Reads the story of a cinematic: its chapters, their shots with title, picture description, note and length in seconds, and the rows of the script under each shot. A shot without "picture" has none yet, and "sound" is the name of the file that a row plays. Also gives the names of all pictures, and the revision that every change needs. Of a long one, a single chapter can be read.',
    inputSchema: fields({ cinematic, chapter: ref('Read only this chapter in full, such as "c2".') }, ['cinematic']),
    annotations: reads,
    run: async ({ cinematic: id, chapter: only }: { cinematic: string; chapter?: string }, db) => {
      const stored = await find(db, id);
      const chapters = toStory(withRefs(stored.data));
      const pictures = (stored.data.pictures ?? []).map(({ id: picture, name }) => ({ picture, name }));
      const about = { ...facts(stored), description: stored.data.description, pictures };
      if (only === undefined) return { ...about, chapters };
      const wanted = chapters.find((told) => told.chapter === only);
      if (!wanted) throw new Refused(`There is no chapter "${only}". There are ${chapters.length}, called "c1" and on.`);
      return { ...about, chapters: outline(chapters), chapter: wanted };
    },
  },
  {
    name: 'create_cinematic',
    title: 'Create a cinematic',
    description:
      'Creates a new cinematic, usually with its whole story in this one call: chapters, shots with picture descriptions, and the rows of the script under each shot. Leave "chapters" out for an empty one. Use it only for a new story, not to change one that exists.',
    inputSchema: fields({ name: nameShape, description: summaryShape, chapters: chaptersShape }, ['name']),
    annotations: adds,
    run: async (story: Story, db, now) => {
      const data = fromStory(story);
      const same = (await listSummaries(db)).find(({ name }) => name.toLowerCase() === data.name.toLowerCase());
      // Mostly the same call sent twice. An assistant could not remove the second copy.
      if (same) {
        throw new Refused(
          `Nothing was created: a cinematic called "${same.name}" exists already, with the id "${same.id}". Read and change that one, or choose another name.`,
        );
      }
      const saved = await store(db, crypto.randomUUID(), 0, data, now);
      if (!saved) throw new Error('A new cinematic was refused');
      return { ...facts(saved), chapters: outline(toStory(withRefs(data))) };
    },
  },
  {
    name: 'edit_script',
    title: 'Edit the script',
    description:
      'Changes, moves and adds rows of the script: lines, pauses, music, ambience and effects. Names are those of the revision you read, for the whole call. All of it is saved, or nothing. To remove rows, use remove_parts.',
    inputSchema: edits({
      change: list('Changes rows. Fields left out stay as they are.', fields({ row, ...rowWords }, ['row'])),
      move: list('Moves rows, also under another shot.', fields({ row, after: afterRow }, ['row', 'after'])),
      add: list('Adds rows.', fields({ after: afterRow, rows: { ...rowsShape, minItems: 1 } }, ['after', 'rows'])),
    }),
    annotations: adds,
    run: ({ cinematic: id, revision: rev, ...changes }: Edit & RowChanges, db, now) => {
      needsSome(changes);
      return edit(db, { cinematic: id, revision: rev }, now, (data) => changeRows(data, changes));
    },
  },
  {
    name: 'edit_shots',
    title: 'Edit shots and chapters',
    description:
      'Renames, describes, moves and adds shots and chapters, and sets how long a shot is. Names are those of the revision you read, for the whole call. All of it is saved, or nothing. The rows under a shot move with it. A chapter whose last shot is moved out goes away at once, and its name with it. To remove shots or chapters, use remove_parts.',
    inputSchema: edits({
      change_chapters: list('Renames chapters.', fields({ chapter, title: chapterTitle }, ['chapter', 'title'])),
      change_shots: list(
        'Changes shots. Fields left out stay as they are, and an empty text removes what was there.',
        fields(
          {
            shot,
            ...shotWords,
            length: {
              ...shotLength,
              description: 'Exactly this length in seconds. Words that do not fit go on over the next shot.',
            },
          },
          ['shot'],
        ),
      ),
      split_chapters: list(
        'Begins a new chapter with a shot that is already there. The shots after it go along.',
        fields({ shot, title: chapterTitle }, ['shot', 'title']),
      ),
      move_chapters: list('Moves chapters with their shots.', fields({ chapter, after: afterChapter }, ['chapter', 'after'])),
      move_shots: list('Moves shots, also into another chapter.', fields({ shot, after: afterShot }, ['shot', 'after'])),
      add_shots: list(
        'Adds shots, written as in create_cinematic. They go to the very end when "after" is left out.',
        fields({ after: afterShot, shots: briefly(shotsShape) }, ['shots']),
      ),
      add_chapters: list(
        'Adds chapters with their shots, written as in create_cinematic. They go to the very end when "after" is left out.',
        fields({ after: afterChapter, chapters: briefly(chaptersShape) }, ['chapters']),
      ),
    }),
    annotations: adds,
    run: ({ cinematic: id, revision: rev, ...changes }: Edit & ShotChanges, db, now) => {
      needsSome(changes);
      return edit(db, { cinematic: id, revision: rev }, now, (data) => changeShots(data, changes));
    },
  },
  {
    name: 'look_at_pictures',
    title: 'Look at pictures',
    description:
      'Shows pictures of a cinematic with their names and the prompts they were made with: one alone large and with its whole prompt, to find what is wrong in it or to make it again, or up to 4 in small, such as to match their style. Use it only when it matters how they look: read_cinematic already tells which shots have one.',
    inputSchema: fields(
      { cinematic, pictures: { ...list('The ids of pictures that read_cinematic told.', ref('A picture.')), maxItems: 4 } },
      ['cinematic', 'pictures'],
    ),
    annotations: reads,
    run: async ({ cinematic: id, pictures: wanted }: { cinematic: string; pictures: string[] }, db, _, studio) => {
      const { data } = await find(db, id);
      const found = [...new Set(wanted)].map((picture) => pictureOf(data.pictures, { picture }) ?? unknownPicture(picture));
      const images: Glimpse[] = [];
      const told = [];
      // One alone is looked at closely, to find what is wrong in it or to make it again.
      const close = found.length === 1;
      for (const one of found) {
        const { id: picture, name, prompt } = one;
        const glimpse = await glimpseOf(studio, one, close);
        if (glimpse) images.push(glimpse);
        const words = !close && prompt && prompt.length > MAX_TOLD ? `${prompt.slice(0, MAX_TOLD)}…` : prompt;
        told.push({ picture, name, prompt: words, image: glimpse ? images.length : 'It cannot be shown now.' });
      }
      return new Seen({ pictures: told }, images);
    },
  },
  {
    name: 'put_picture',
    title: 'Put a picture into a shot',
    description:
      'Puts one picture into one shot: a picture file of this chat, made here or attached by the person, as "file", or one that is in the cinematic already as "picture". Send one of the two. The picture that the shot had before stays in the cinematic.',
    // ChatGPT reads here which field takes a file, and hands it over as an address.
    _meta: { 'openai/fileParams': ['file'] },
    inputSchema: edits({
      shot,
      file: chatFile('The picture file of this chat itself. JPG, PNG or WebP, up to 14 MB.'),
      picture: ref('The id of a picture that read_cinematic told.'),
      prompt: {
        type: 'string',
        maxLength: MAX_PROMPT,
        description:
          'Only with "file". Always send it for a picture made in this chat: the whole prompt it was made with, word for word, so that it can be made again. Leave it out for a picture that the person attached, unless they told the prompt.',
      },
    }, ['shot']),
    annotations: adds,
    prepare: prepareFile('picture'),
    run: async ({ cinematic: id, revision, shot: wanted, file, picture, prompt }: PutPicture, db, now, studio) => {
      if ((file === undefined) === (picture === undefined)) {
        throw file ? new Refused('Send either "file" or "picture", not both.') : notArrived('picture');
      }
      if (picture !== undefined && prompt !== undefined) throw new Refused('Send "prompt" only with "file".');
      // Before anything is fetched and takes room.
      const { rev, data } = await find(db, id);
      if (rev !== revision) throw changedMeanwhile();
      const into = withRefs(data).shots.find((one) => shotRef(one.key) === wanted);
      if (!into?.key) throw new Refused(`There is no shot "${wanted}". Read the cinematic for the names it has now.`);
      const { key } = into;
      if (picture !== undefined && !pictureOf(data.pictures, { picture })) {
        unknownPicture(picture);
      }
      const added = file && (await takePicture(studio, file, into, data.pictures ?? [], now));
      const answered = await edit(db, { cinematic: id, revision }, now, (original) => {
        const now = withoutRefs(withRefs(original));
        if (!added) return putInShot(now, key, picture);
        const brought = bringIn(now, added, { shot: key, was: into.picture });
        const shown = pictureOf(brought.pictures, brought.shots.find((one) => one.key === key) ?? {});
        // One that was there already may have words that the person wrote.
        return prompt?.trim() && shown && !shown.prompt ? setPrompt(brought, shown.id, prompt.trim()) : brought;
      });
      // Nothing else is different, and with many pictures the rest would be told again for each.
      return { revision: answered.revision, ...('saved' in answered ? { saved: answered.saved } : { put_into: wanted }) };
    },
  },
  {
    name: 'put_sound',
    title: 'Put a sound into the script',
    description:
      'Puts one sound file of this chat onto one row of the script: a recorded voice onto its line, or a sound onto a row of music, ambience or effect. A sound that the row had before is replaced. For a new piece of music, ambience or effect, first add its row with edit_script. The shot becomes longer when its voice needs it.',
    _meta: { 'openai/fileParams': ['file'] },
    inputSchema: edits({ row, file: chatFile('The sound file of this chat itself. MP3, WAV, M4A or OGG, up to 30 MB.') }, ['row']),
    annotations: adds,
    prepare: prepareFile('sound'),
    run: async ({ cinematic: id, revision, row: wanted, file }: PutSound, db, now, studio) => {
      if (!file) throw notArrived('sound');
      // Before anything is fetched and takes room.
      const { rev, data } = await find(db, id);
      if (rev !== revision) throw changedMeanwhile();
      const entries = entriesOf(withRefs(data));
      const at = entries.findIndex(({ item }) => refOf(item) === wanted);
      const entry = entries[at];
      if (!entry) throw new Refused(`There is no row "${wanted}". Read the cinematic for the names it has now.`);
      if (entry.kind === 'chapter' || entry.kind === 'picture' || entry.kind === 'pause') {
        throw new Refused(`"${wanted}" cannot have a sound. Name a row of kind line, music, ambience or effect.`);
      }
      if (goesOn(entry)) {
        throw new Refused(`"${wanted}" goes on from the ${entry.kind} before it. Name the row where that one begins.`);
      }
      const words = entry.kind === 'line' ? entry.item.text : entry.item.name;
      const sound = await takeSound(studio, file, now);
      const answered = await edit(db, { cinematic: id, revision }, now, (original) => {
        const whole = withoutRefs(withRefs(original));
        const target = targetOfEntry(whole, at);
        const changed = target && bringInSound(whole, sound, goalOf(target));
        if (!changed) throw new Error('A row has no place for its sound');
        return checked(changed);
      });
      const length = Math.round(sound.duration * 10) / 10;
      if ('saved' in answered) return { revision: answered.revision, saved: answered.saved };
      // With the words, so that a sound on a wrong row is noticed. The shot is told as well: it can have another length and order now.
      return { revision: answered.revision, put_into: wanted, words, sound_length: length, changed_shots: answered.changed_shots };
    },
  },
  {
    name: 'remove_parts',
    title: 'Remove rows, shots or chapters',
    description:
      'Removes parts of a story. A shot goes with the rows under it; move the ones to keep to another shot first. Music and ambience that also play over later shots stay, and start with the next one. Of a chapter only the heading goes, and its shots join the chapter before it; to remove the shots as well, name them too. The last shot and the only chapter stay. A whole cinematic cannot be deleted.',
    inputSchema: edits({
      rows: list('Rows to remove.', row),
      shots: list('Shots to remove.', shot),
      chapters: list('Chapters to remove.', chapter),
    }),
    annotations: takesAway,
    run: ({ cinematic: id, revision: rev, ...parts }: Edit & Removals, db, now) => {
      needsSome(parts);
      return edit(db, { cinematic: id, revision: rev }, now, (data) => removeParts(data, parts));
    },
  },
];

/** As an assistant sees them. */
export const tools = all.map(({ name, title, description, inputSchema, annotations, _meta }) => ({
  name,
  title,
  description,
  inputSchema,
  annotations,
  ...(_meta && { _meta }),
}));

export interface ToolResult {
  text: string;
  images: Glimpse[];
  isError: boolean;
}

/** Undefined when there is no such tool. What went wrong is told in words, for the assistant to act on. */
export async function callTool(name: string, given: unknown, studio: Studio, now: number): Promise<ToolResult | undefined> {
  const tool = all.find((one) => one.name === name);
  if (!tool) return undefined;
  try {
    const sent = tool.prepare ? tool.prepare(given) : given;
    checkShape(sent, tool.inputSchema, 'arguments');
    const result = await tool.run(sent as never, studio.db, now, studio);
    const { told, images } = result instanceof Seen ? result : new Seen(result, []);
    return { text: JSON.stringify(told), images, isError: false };
  } catch (error) {
    if (error instanceof Refused) return { text: error.message, images: [], isError: true };
    console.error(error);
    return {
      text: 'The studio is not available right now. The change may or may not be saved: read before you try again.',
      images: [],
      isError: true,
    };
  }
}
