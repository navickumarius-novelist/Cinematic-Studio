import { MAX_PICTURE, MAX_SOUND } from '../src/data/files';
import { Refused } from '../src/story/shape';

/** Getting a picture or a sound out of the chat of an assistant, from the address it hands over for a short while. */

export type FileIs = 'picture' | 'sound';
const MAX = { picture: MAX_PICTURE, sound: MAX_SOUND };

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

export const notArrived = (is: FileIs) =>
  new Refused(
    `The ${is} did not arrive. Pass the ${is} file of this chat itself as "file", not a path or a description of it, and try once more. If it fails again, tell the person to save the ${is} and to add it in the studio.`,
  );

function place(address: string, is: FileIs, from?: URL): URL {
  if (!URL.canParse(address, from?.href)) throw notArrived(is);
  const url = new URL(address, from?.href);
  const known = url.protocol === 'https:' && !url.port && !url.username && PLACES.some((one) => one.test(url.hostname));
  if (!known) {
    // The name alone, to see when ChatGPT begins to use a new place.
    console.warn(`A ${is} was refused from`, url.hostname.slice(0, 100));
    throw new Refused(
      `A ${is} is taken only from the chat itself, and not from "${url.hostname.slice(0, 100)}". Pass the ${is} file of this chat as "file". If that is what you did, tell the person this address, and to add the ${is} in the studio.`,
    );
  }
  return url;
}

/** Stops as soon as it is too much, whatever the sender said about its size. */
async function readAll(body: ReadableStream<Uint8Array>, is: FileIs): Promise<ArrayBuffer> {
  // Grown as needed and not gathered in parts first: a large sound would not fit into the memory twice.
  let whole = new Uint8Array(1024 * 1024);
  let size = 0;
  const reader = body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.byteLength > MAX[is]) {
      await reader.cancel();
      throw new Refused(`The ${is} is too large: at most ${MAX[is] / 1024 / 1024} MB fit.`);
    }
    if (size + value.byteLength > whole.length) {
      const larger = new Uint8Array(Math.min(MAX[is], Math.max(whole.length * 2, size + value.byteLength)));
      larger.set(whole.subarray(0, size));
      whole = larger;
    }
    whole.set(value, size);
    size += value.byteLength;
  }
  return whole.buffer.slice(0, size);
}

export async function fetchFile(address: string, is: FileIs): Promise<ArrayBuffer> {
  let url = place(address, is);
  try {
    const signal = AbortSignal.timeout(TIMEOUT);
    for (let moves = 0; moves <= MAX_MOVES; moves++) {
      const response = await fetch(url, { redirect: 'manual', signal });
      const next = response.status >= 300 && response.status < 400 ? response.headers.get('Location') : null;
      if (response.ok && response.body) return await readAll(response.body, is);
      await response.body?.cancel();
      if (next === null) {
        console.warn(`A ${is} of a chat was not given`, url.hostname, response.status);
        break;
      }
      url = place(next, is, url);
    }
  } catch (error) {
    if (error instanceof Refused) throw error;
    // Without the address: whoever has it can get the file.
    console.error(`A ${is} of a chat could not be fetched`, error instanceof Error ? error.name : '');
  }
  throw notArrived(is);
}
