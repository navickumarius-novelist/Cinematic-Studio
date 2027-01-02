import { handle } from './api';
import type { Database } from './database';
import { type Bucket, handleFiles } from './files';
import { handleMcp } from './mcp';
import type { Images } from './shrink';

export interface Stores {
  DB: Database;
  FILES: Bucket;
  IMAGES: Images;
  /** How much the files may take in all, in millions of bytes. */
  FILE_ROOM_MB: string;
}

/** Leads a request that has already been let in to what answers it, on Cloudflare and on this computer. */
export function serve(request: Request, { DB: db, FILES: bucket, IMAGES: images, FILE_ROOM_MB }: Stores): Promise<Response> {
  const [, , collection, ...rest] = new URL(request.url).pathname.split('/');
  // Anything but a number leaves no room, instead of no limit.
  const room = (Number(FILE_ROOM_MB) || 0) * 1_000_000;
  const files = { db, bucket, room };
  if (collection === 'files') return handleFiles(request, files);
  if (collection === 'mcp' && rest.length === 0) return handleMcp(request, { ...files, images });
  return handle(request, db);
}
