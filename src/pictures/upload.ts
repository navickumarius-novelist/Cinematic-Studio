import { HEAD, MAX_PICTURE, MAX_SOUND, fileAddress, pictureType, soundType } from '../data/files';

/** Bringing a picture or a sound from this device to the file storage. */

const KB = 1024;
const MB = KB * KB;

/** 3460301 → "3.3 MB" */
export function formatSize(bytes: number): string {
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / KB))} KB`;
  return `${Math.round((bytes / MB) * 10) / 10} MB`;
}

export type FileIs = 'picture' | 'sound';
const MAX = { picture: MAX_PICTURE, sound: MAX_SOUND };
const typeOf = { picture: pictureType, sound: soundType };

/** What is wrong with a file, as it goes on after its name. */
export const refusals = {
  // Rounded up, so that it never reads as the size that is allowed.
  tooLarge: (bytes: number, is: FileIs = 'picture') =>
    `is ${Math.ceil((bytes / MB) * 10) / 10} MB. A ${is} can be up to ${MAX[is] / MB} MB.`,
  otherType: { picture: 'is not a picture. Use JPG, PNG or WebP.', sound: 'is not a sound. Use MP3, WAV, M4A or OGG.' },
  damaged: {
    picture: 'cannot be opened. It may be damaged.',
    sound: 'cannot be opened. It may be damaged, or this browser does not know its kind. Use MP3, WAV, M4A or OGG.',
  },
  noPlace: 'was not added. The place it was for is gone, or another sound begins there now.',
  already: 'is already in Pictures.',
  arriving: 'is on its way already.',
  full: 'did not fit. The room for pictures and sound is full.',
};

/** Why a file is not taken, as far as it can be told at once. */
export async function refusalOf(file: Blob, is: FileIs = 'picture'): Promise<string | undefined> {
  let head: Uint8Array;
  try {
    head = new Uint8Array(await file.slice(0, HEAD).arrayBuffer());
  } catch {
    // A folder, or a file that has been moved meanwhile.
    return refusals.otherType[is];
  }
  if (!typeOf[is](head)) return refusals.otherType[is];
  return file.size > MAX[is] ? refusals.tooLarge(file.size, is) : undefined;
}

/** Wide enough for everything but the player. In pixels. */
const SMALL_WIDTH = 640;
/** A file below this is small enough by itself. */
const WORTH_IT = 150 * KB;

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.8));

/** The size of a picture, and a small copy, so that a long timeline does not load every picture whole. */
export async function measure(file: Blob): Promise<{ width: number; height: number; small?: Blob }> {
  const picture = await createImageBitmap(file);
  try {
    const { width, height } = picture;
    if (file.size < WORTH_IT) return { width, height };
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, SMALL_WIDTH / width);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const drawing = canvas.getContext('2d');
    if (!drawing) return { width, height };
    drawing.imageSmoothingQuality = 'high';
    drawing.drawImage(picture, 0, 0, canvas.width, canvas.height);
    let small = await toBlob(canvas, 'image/webp');
    // Safari cannot make this type and gives a much larger one instead.
    if (small?.type !== 'image/webp') small = await toBlob(canvas, 'image/jpeg');
    return small && small.size < file.size ? { width, height, small } : { width, height };
  } finally {
    picture.close();
  }
}

/** Whether two files are the same inside, whatever they are called. */
export async function isSame(a: Blob, b: Blob): Promise<boolean> {
  if (a.size !== b.size) return false;
  const [one, other] = (await Promise.all([a.arrayBuffer(), b.arrayBuffer()])).map((part) => new Uint8Array(part));
  return one!.every((byte, index) => byte === other![index]);
}

/** Reading only spares an upload, so it is not waited for long. In milliseconds. */
const READ_TIMEOUT = 60 * 1000;

/** A stored file. */
export async function read(id: string): Promise<Blob> {
  const answer = await fetch(fileAddress(id), { signal: AbortSignal.timeout(READ_TIMEOUT) });
  if (!answer.ok) throw new Error(`Reading a file: ${answer.status}`);
  return answer.blob();
}

/** The storage answered that it will not take the file, so trying again is of no use. */
export class Refused extends Error {}

/** A connection that has died does not always say so. In milliseconds. */
const TIMEOUT = 10 * 60 * 1000;

/** Stores a file under a name. The same one can be sent again. Tells how many bytes have gone. */
export function send(id: string, file: Blob, onSent: (bytes: number) => void, is: FileIs = 'picture'): Promise<void> {
  return new Promise((done, fail) => {
    // `fetch` cannot tell how far it has got.
    const request = new XMLHttpRequest();
    request.open('PUT', fileAddress(id));
    request.timeout = TIMEOUT;
    request.upload.onprogress = ({ loaded }) => onSent(Math.min(loaded, file.size));
    request.onload = () => {
      const { status, responseURL } = request;
      // An ended sign-in can answer with its own page, which is not the storage saying yes.
      const own = new URL(responseURL || location.href).pathname === fileAddress(id);
      if (status === 200 && own) done();
      else if (status === 507) fail(new Refused(refusals.full));
      else if (status === 413) fail(new Refused(refusals.tooLarge(file.size, is)));
      else if (status === 415) fail(new Refused(refusals.otherType[is]));
      else fail(new Error(`Upload: ${status}`));
    };
    request.onerror = request.ontimeout = request.onabort = () => fail(new Error('Upload: no connection'));
    request.send(file);
  });
}

/** More at once would only hold each other up, and take memory. */
const AT_ONCE = 3;
let running = 0;
const waiting: (() => void)[] = [];

export async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running < AT_ONCE) running++;
  // Whoever finishes hands over its place.
  else await new Promise<void>((go) => waiting.push(go));
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}
