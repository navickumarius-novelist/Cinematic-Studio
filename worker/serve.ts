import { handle } from './api';
import type { Database } from './database';
import { type Bucket, handleFiles } from './files';

export interface Stores {
  DB: Database;
  FILES: Bucket;
  /** How much the files may take in all, in millions of bytes. */
  FILE_ROOM_MB: string;
}

/** Leads a request that has already been let in to what answers it, on Cloudflare and on this computer. */
export function serve(request: Request, { DB: db, FILES: bucket, FILE_ROOM_MB }: Stores): Promise<Response> {
  const [, , collection] = new URL(request.url).pathname.split('/');
  // Anything but a number leaves no room, instead of no limit.
  const room = (Number(FILE_ROOM_MB) || 0) * 1_000_000;
  return collection === 'files' ? handleFiles(request, { db, bucket, room }) : handle(request, db);
}
