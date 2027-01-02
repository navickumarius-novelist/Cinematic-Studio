import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { isSignedIn } from './access';
import worker from './index';

const ALGORITHM = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const NOW = 1_800_000_000_000;
const seconds = NOW / 1000;
const good = { iss: 'https://team', aud: ['studio'], exp: seconds + 60, nbf: seconds - 60 };
let keys: CryptoKeyPair;
let otherKeys: CryptoKeyPair;

const makeKeys = () =>
  crypto.subtle.generateKey(
    { ...ALGORITHM, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ['sign', 'verify'],
  );
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
async function token(claims: object, head: object = { alg: 'RS256', kid: 'k1' }, pair = keys) {
  const signed = `${encode(head)}.${encode(claims)}`;
  const signature = await crypto.subtle.sign(ALGORITHM, pair.privateKey, Buffer.from(signed));
  return `${signed}.${Buffer.from(signature).toString('base64url')}`;
}
const ask = (assertion?: string) =>
  new Request('https://studio/api/cinematics', {
    headers: assertion ? { 'Cf-Access-Jwt-Assertion': assertion } : {},
  });
/** Every test has its own sign-in service, because keys are remembered per service. */
let team = 0;
async function check(claims: object, head?: object, pair?: CryptoKeyPair) {
  const settings = { ACCESS_TEAM: `https://team${++team}`, ACCESS_AUDIENCE: 'studio' };
  const own = { iss: settings.ACCESS_TEAM, ...claims };
  return isSignedIn(ask(await token(own, head, pair)), settings, NOW);
}

beforeAll(async () => {
  [keys, otherKeys] = await Promise.all([makeKeys(), makeKeys()]);
  const jwk = await crypto.subtle.exportKey('jwk', keys.publicKey);
  vi.stubGlobal('fetch', async () => Response.json({ keys: [{ ...jwk, kid: 'k1' }] }));
});
afterEach(() => vi.restoreAllMocks());

describe('sign-in', () => {
  const { aud, exp, nbf } = good;

  it('lets in a request that Cloudflare Access signed', async () => {
    expect(await check({ aud, exp, nbf })).toBe(true);
  });

  it('refuses everything else', async () => {
    expect(await check({ aud, exp: seconds - 60, nbf })).toBe(false);
    expect(await check({ aud, nbf })).toBe(false);
    expect(await check({ aud, exp, nbf: seconds + 60 })).toBe(false);
    expect(await check({ aud: ['another project'], exp, nbf })).toBe(false);
    expect(await check({ exp, nbf })).toBe(false);
    expect(await check({ aud, exp, nbf, iss: 'https://elsewhere' })).toBe(false);
    expect(await check({ aud, exp, nbf }, { alg: 'none', kid: 'k1' })).toBe(false);
    expect(await check({ aud, exp, nbf }, { alg: 'RS256', kid: 'unknown' })).toBe(false);
    expect(await check({ aud, exp, nbf }, undefined, otherKeys)).toBe(false);
  });

  it('stops trusting a key that was withdrawn', async () => {
    const settings = { ACCESS_TEAM: 'https://withdrawn', ACCESS_AUDIENCE: 'studio' };
    const request = ask(await token({ iss: settings.ACCESS_TEAM, aud, exp: exp + 86_400 }));
    expect(await isSignedIn(request, settings, NOW)).toBe(true);
    const withKeys = fetch;
    vi.stubGlobal('fetch', async () => Response.json({ keys: [] }));
    expect(await isSignedIn(request, settings, NOW + 2 * 3600 * 1000)).toBe(false);
    vi.stubGlobal('fetch', withKeys);
  });

  it('refuses when the token is missing or broken, or the settings are', async () => {
    const settings = { ACCESS_TEAM: 'https://team', ACCESS_AUDIENCE: 'studio' };
    expect(await isSignedIn(ask(), settings, NOW)).toBe(false);
    expect(await isSignedIn(ask('not.a.token'), settings, NOW)).toBe(false);
    expect(await isSignedIn(ask(await token(good)), {}, NOW)).toBe(false);
  });

  it('answers a stranger without touching the database', async () => {
    const response = await worker.fetch(ask(), {
      ACCESS_TEAM: 'https://team',
      ACCESS_AUDIENCE: 'studio',
      FILE_ROOM_MB: '1',
      get FILES(): never {
        throw new Error('The files were asked');
      },
      get IMAGES(): never {
        throw new Error('The pictures were asked');
      },
      get DB(): never {
        throw new Error('The database was asked');
      },
    });
    expect(response.status).toBe(401);
  });
});
