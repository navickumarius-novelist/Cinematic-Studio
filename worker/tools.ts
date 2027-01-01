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
  chaptersShape,
  fromStory,
  nameShape,
  rowWords,
  rowsShape,
  shotLength,
  shotWords,
  shotsShape,
  summaryShape,
  toStory,
  withRefs,
  withoutRefs,
} from '../src/story/story';
import { type Database, listSummaries, read, save } from './database';
import { MAX_BYTES, sizeOf } from './http';

/** What an assistant can do. Deleting a cinematic is left out on purpose. */
interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Shape;
  annotations: Record<'readOnlyHint' | 'destructiveHint' | 'idempotentHint' | 'openWorldHint', boolean>;
  run: (given: never, db: Database, now: number) => Promise<unknown>;
}

export const instructions = `Cinematic Studio keeps cinematics: stories told with pictures, voices, music and sound on one timeline. Here you write and edit the story in words. Pictures and audio cannot be added here, and cinematics cannot be deleted.

A cinematic has chapters. A chapter has shots, and each shot is one picture. Under a shot stand the rows of the script, in order: spoken lines, pauses, music, ambience and effects. The studio works out all timing from the words.

To write a new story, send all of it with create_cinematic in one call. To change one, call read_cinematic first, then send the "revision" you read with the change, and put as many changes as you can into one call. Every change answers with the new revision, which the next change needs, the shots of each chapter in order, and in full only the shots that changed. There is no need to read again after it.

Things are called by names such as "c2" (chapter), "s5" (shot) and "s5.3" (row). A shot keeps its name when it moves. Chapters and the rows under a shot are counted again after each change. Under a shot that is not in the answer, the rows kept their names. The number of a shot is only its place: "02A" is the first shot of the second chapter.

Music and ambience belong to the shot they stand under, like everything else there. One that continues goes on from whatever comes before it of its kind.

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
const edits = (changes: Record<string, Shape>) => fields({ cinematic, revision, ...changes }, ['cinematic', 'revision']);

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
      'Reads the story of a cinematic: its chapters, their shots with title, picture description, note and length in seconds, and the rows of the script under each shot. Also gives the revision that every change needs. Of a long one, a single chapter can be read.',
    inputSchema: fields({ cinematic, chapter: ref('Read only this chapter in full, such as "c2".') }, ['cinematic']),
    annotations: reads,
    run: async ({ cinematic: id, chapter: only }: { cinematic: string; chapter?: string }, db) => {
      const stored = await find(db, id);
      const chapters = toStory(withRefs(stored.data));
      const about = { ...facts(stored), description: stored.data.description };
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
export const tools = all.map(({ name, title, description, inputSchema, annotations }) => ({
  name,
  title,
  description,
  inputSchema,
  annotations,
}));

export interface ToolResult {
  text: string;
  isError: boolean;
}

/** Undefined when there is no such tool. What went wrong is told in words, for the assistant to act on. */
export async function callTool(name: string, given: unknown, db: Database, now: number): Promise<ToolResult | undefined> {
  const tool = all.find((one) => one.name === name);
  if (!tool) return undefined;
  try {
    checkShape(given, tool.inputSchema, 'arguments');
    return { text: JSON.stringify(await tool.run(given as never, db, now)), isError: false };
  } catch (error) {
    if (error instanceof Refused) return { text: error.message, isError: true };
    console.error(error);
    return {
      text: 'The studio is not available right now. The change may or may not be saved: read before you try again.',
      isError: true,
    };
  }
}
