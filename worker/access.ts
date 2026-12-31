export interface AccessSettings {
  /** Address of the sign-in service, such as https://name.cloudflareaccess.com */
  ACCESS_TEAM: string;
  /** Names this studio among everything the sign-in service protects. */
  ACCESS_AUDIENCE: string;
}

type Keys = Map<string, CryptoKey>;
/** Leaves room for clocks that differ a little. In seconds. */
const LEEWAY = 30;
const RELOAD_AFTER = 60 * 1000;
/** A key that was withdrawn stops working after this long. */
const TRUST_FOR = 60 * 60 * 1000;
const ALGORITHM = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };

const known = new Map<string, { keys: Keys; loadedAt: number }>();

async function loadKeys(team: string): Promise<Keys> {
  const response = await fetch(`${team}/cdn-cgi/access/certs`);
  if (!response.ok) throw new Error(`Sign-in keys: ${response.status}`);
  const { keys } = (await response.json()) as { keys: (JsonWebKey & { kid: string })[] };
  const loaded: Keys = new Map();
  for (const key of keys) {
    loaded.set(key.kid, await crypto.subtle.importKey('jwk', key, ALGORITHM, false, ['verify']));
  }
  return loaded;
}

/** The keys change every few weeks, so an unknown one is a reason to look again, but not nonstop. */
async function findKey(team: string, id: string, now: number): Promise<CryptoKey | undefined> {
  let entry = known.get(team);
  const age = entry ? now - entry.loadedAt : Infinity;
  if (!entry || age > TRUST_FOR || (!entry.keys.has(id) && age > RELOAD_AFTER)) {
    entry = { keys: await loadKeys(team), loadedAt: now };
    known.set(team, entry);
  }
  return entry.keys.get(id);
}

const bytes = (part: string) =>
  Uint8Array.from(atob(part.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const json = (part: string): Record<string, unknown> =>
  JSON.parse(new TextDecoder().decode(bytes(part)));

/**
 * Whether Cloudflare Access let this request in. The page in front already asks for sign-in; this
 * is the second lock, so that the saved work stays closed even if the first is ever left open.
 */
export async function isSignedIn(
  request: Request,
  { ACCESS_TEAM: team, ACCESS_AUDIENCE: audience }: Partial<AccessSettings>,
  now = Date.now(),
): Promise<boolean> {
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token || !team || !audience) return false;
  try {
    const [head = '', body = '', signature = '', ...rest] = token.split('.');
    if (rest.length > 0) return false;
    const { alg, kid } = json(head);
    if (alg !== 'RS256' || typeof kid !== 'string') return false;
    const key = await findKey(team, kid, now);
    if (!key) return false;
    const signed = new TextEncoder().encode(`${head}.${body}`);
    if (!(await crypto.subtle.verify(ALGORITHM, key, bytes(signature), signed))) return false;

    const { iss, aud, exp, nbf } = json(body);
    const seconds = now / 1000;
    return (
      iss === team &&
      [aud].flat().includes(audience) &&
      typeof exp === 'number' &&
      exp > seconds - LEEWAY &&
      (nbf === undefined || (typeof nbf === 'number' && nbf < seconds + LEEWAY))
    );
  } catch {
    return false;
  }
}
