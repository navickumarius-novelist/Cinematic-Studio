import { MAX_PICTURE } from '../src/data/files';
import { Refused } from '../src/story/shape';

/** Getting a picture out of the chat of an assistant, from the address it hands over for a short while. */

/** In milliseconds. */
const TIMEOUT = 30 * 1000;
const MAX_MOVES = 3;

/**
 * Where ChatGPT keeps the files of a chat. Any other address is refused: a text that misleads the
 * assistant could otherwise have it send a story away as part of an address.
 */
const PLACES = [
  /\.oaiusercontent\.com$/,
  // Some come straight from the storage behind it, one for each region. Anybody can open a storage
  // there under a free name, so only names that were all taken on 2027-01-02 are here, as its DNS told.
  // Add one only when it is taken too: a free one could be opened by a stranger.
  /^oaisdmntpr(australiaeast|brazilsouth|centralindia(dr)?|centralus(dr)?|denmarkeast|eastus[23]?|italynorth|japaneast(dr)?|koreacentral(dr)?|northcentralus|northeu|northeurope|polandcentral|seasia(dr)?|southcentralus|uaenorthdr|uksouthdr|ukwest|westcentralus|westus[23]?)\.blob\.core\.windows\.net$/,
];

export const NOT_ARRIVED =
  'The picture did not arrive. Pass the picture file of this chat itself as "file", not a path or a description of it, and try once more. If it fails again, tell the person to save the picture and to add it to the shot in the studio.';

function place(address: string, from?: URL): URL {
  if (!URL.canParse(address, from?.href)) throw new Refused(NOT_ARRIVED);
  const url = new URL(address, from?.href);
  const known = url.protocol === 'https:' && !url.port && !url.username && PLACES.some((one) => one.test(url.hostname));
  if (!known) {
    // The name alone, to see when ChatGPT begins to use a new place.
    console.warn('A picture was refused from', url.hostname.slice(0, 100));
    throw new Refused(
      `Pictures are taken only from the chat itself, and not from "${url.hostname.slice(0, 100)}". Pass the picture file of this chat as "file". If that is what you did, tell the person this address, and to add the picture in the studio.`,
    );
  }
  return url;
}

/** Stops as soon as it is too much, whatever the sender said about its size. */
async function readAll(body: ReadableStream<Uint8Array>): Promise<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_PICTURE) {
      await reader.cancel();
      throw new Refused(`The picture is too large: at most ${MAX_PICTURE / 1024 / 1024} MB fit.`);
    }
    parts.push(value);
  }
  const whole = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.byteLength;
  }
  return whole.buffer;
}

export async function fetchPicture(address: string): Promise<ArrayBuffer> {
  let url = place(address);
  try {
    const signal = AbortSignal.timeout(TIMEOUT);
    for (let moves = 0; moves <= MAX_MOVES; moves++) {
      const response = await fetch(url, { redirect: 'manual', signal });
      const next = response.status >= 300 && response.status < 400 ? response.headers.get('Location') : null;
      if (response.ok && response.body) return await readAll(response.body);
      await response.body?.cancel();
      if (next === null) {
        console.warn('A picture of a chat was not given', url.hostname, response.status);
        break;
      }
      url = place(next, url);
    }
  } catch (error) {
    if (error instanceof Refused) throw error;
    // Without the address: whoever has it can get the picture.
    console.error('A picture of a chat could not be fetched', error instanceof Error ? error.name : '');
  }
  throw new Refused(NOT_ARRIVED);
}
