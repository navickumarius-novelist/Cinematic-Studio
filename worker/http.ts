/** The database takes at most 2 MB in one row. */
export const MAX_BYTES = 1_900_000;

export const sizeOf = (text: string) => new TextEncoder().encode(text).length;

export const answer = (status: number, body: unknown, headers?: Record<string, string>): Response =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

/** What was sent, undefined when it is not JSON at all, or the answer that turns it away. */
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  // Another website cannot send this type without the browser asking first, and it is refused then.
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
    return answer(415, { error: 'Expected JSON' });
  }
  // Turned away before it is read, when the sender says how much it is.
  if (Number(request.headers.get('Content-Length')) > maxBytes) {
    return answer(413, { error: 'Too large' });
  }
  const text = await request.text();
  if (sizeOf(text) > maxBytes) return answer(413, { error: 'Too large' });
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
