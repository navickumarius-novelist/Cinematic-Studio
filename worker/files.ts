import { HEAD, MAX_PICTURE, MAX_SOUND, isId, pictureType, soundType } from '../src/data/files';
import { type Database, rows } from './database';
import { answer } from './http';

/** The part of Cloudflare R2 used here. */
export interface Bucket {
  head(key: string): Promise<object | null>;
  get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null>;
  put(key: string, value: ArrayBuffer, options: { httpMetadata: { contentType: string } }): Promise<unknown>;
}

export interface FileStore {
  db: Database;
  bucket: Bucket;
  /** How many bytes may be stored in all. Cloudflare has no limit of its own, and more costs money. */
  room: number;
}

/**
 * Counts a file before it is stored, in one step with looking whether there is room, so that
 * several at once cannot go over together. Says whether it is counted.
 */
async function claim({ db, room }: FileStore, id: string, size: number, type: string, now: number) {
  const claimed = await rows(
    db,
    `INSERT INTO files (id, size, type, added_at) SELECT ?1, ?2, ?3, ?4
     WHERE (SELECT COALESCE(SUM(size), 0) FROM files) + ?2 <= ?5
     ON CONFLICT DO NOTHING RETURNING id`,
    id,
    size,
    type,
    now,
    room,
  );
  if (claimed.length > 0) return 'new';
  const [known] = await rows<{ size: number }>(db, 'SELECT size FROM files WHERE id = ?', id);
  if (!known) return 'full';
  return known.size === size ? 'known' : 'other';
}

async function store(request: Request, files: FileStore, id: string, now: number): Promise<Response> {
  // Turned away before it is read, when the sender says how much it is.
  if (Number(request.headers.get('Content-Length')) > MAX_SOUND) return answer(413, { error: 'Too large' });
  const content = await request.arrayBuffer();
  const head = new Uint8Array(content, 0, Math.min(HEAD, content.byteLength));
  const picture = pictureType(head);
  if (content.byteLength > (picture ? MAX_PICTURE : MAX_SOUND)) return answer(413, { error: 'Too large' });
  const type = picture ?? soundType(head);
  if (!type) return answer(415, { error: 'Expected a picture (JPG, PNG, WebP) or a sound (MP3, WAV, M4A, OGG)' });

  const claimed = await claim(files, id, content.byteLength, type, now);
  if (claimed === 'full') return answer(507, { error: 'No room left' });
  // A stored file never changes, so that whoever has it can keep it for good.
  if (claimed === 'other') return answer(409, { error: 'Another file has this name' });
  // Sent again because the answer got lost.
  if (claimed === 'known' && (await files.bucket.head(id))) return answer(200, {});
  // Stays counted when this fails: it may have been stored all the same, and then it costs room.
  await files.bucket.put(id, content, { httpMetadata: { contentType: type } });
  return answer(200, {});
}

/** Answers a request for /api/files that has already been let in. */
export async function handleFiles(request: Request, files: FileStore, now = Date.now()): Promise<Response> {
  const [, , , id, ...rest] = new URL(request.url).pathname.split('/');
  if (!isId(id) || rest.length > 0) return answer(404, { error: 'Not found' });
  // Another website cannot send a PUT without the browser asking first, and it is refused then.
  if (request.method === 'PUT') return store(request, files, id, now);
  if (request.method !== 'GET') return answer(405, { error: 'Not allowed' });

  const file = await files.bucket.get(id);
  if (!file) return answer(404, { error: 'Not found' });
  return new Response(file.body, {
    headers: {
      'Content-Type': file.httpMetadata?.contentType ?? 'application/octet-stream',
      // Only in the browser of whoever signed in, never in a shared store on the way.
      'Cache-Control': 'private, max-age=31536000, immutable',
      // A file stays what it is, even one made to look like a page.
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
