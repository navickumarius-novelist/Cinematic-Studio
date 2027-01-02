import { HEAD, MAX_PICTURE, fileAddress, pictureType } from '../data/files';

/** Bringing a picture from this device to the file storage. */

const KB = 1024;
const MB = KB * KB;

/** 3460301 → "3.3 MB" */
export function formatSize(bytes: number): string {
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / KB))} KB`;
  return `${Math.round((bytes / MB) * 10) / 10} MB`;
}

/** What is wrong with a file, as it goes on after its name. */
export const refusals = {
  // Rounded up, so that it never reads as the size that is allowed.
  tooLarge: (bytes: number) =>
    `is ${Math.ceil((bytes / MB) * 10) / 10} MB. A picture can be up to ${MAX_PICTURE / MB} MB.`,
  otherType: 'is not a picture. Use JPG, PNG or WebP.',
  damaged: 'cannot be opened. It may be damaged.',
  already: 'is already in Pictures.',
  arriving: 'is on its way already.',
  full: 'did not fit. The room for pictures and sound is full.',
};

/** Why a file is not taken, as far as it can be told at once. */
export async function refusalOf(file: Blob): Promise<string | undefined> {
  let head: Uint8Array;
  try {
    head = new Uint8Array(await file.slice(0, HEAD).arrayBuffer());
  } catch {
    // A folder, or a file that has been moved meanwhile.
    return refusals.otherType;
  }
  if (!pictureType(head)) return refusals.otherType;
  return file.size > MAX_PICTURE ? refusals.tooLarge(file.size) : undefined;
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
  if (!answer.ok) throw new Error(`Reading a picture: ${answer.status}`);
  return answer.blob();
}

/** The storage answered that it will not take the file, so trying again is of no use. */
export class Refused extends Error {}

/** A connection that has died does not always say so. In milliseconds. */
const TIMEOUT = 10 * 60 * 1000;

/** Stores a file under a name. The same one can be sent again. Tells how many bytes have gone. */
export function send(id: string, file: Blob, onSent: (bytes: number) => void): Promise<void> {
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
      else if (status === 413) fail(new Refused(refusals.tooLarge(file.size)));
      else if (status === 415) fail(new Refused(refusals.otherType));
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
