import { answer, readJson } from './http';
import { GLIMPSE } from './shrink';
import { type Studio, callTool, instructions, tools } from './tools';

/**
 * The address an AI assistant connects to. It speaks the Model Context Protocol over HTTP, the small
 * part of it that tools need: one question, one answer, and nothing remembered in between.
 *
 * Since 2026-07-28 every request says by itself which version it speaks. Before that, a connection
 * began with "initialize". Assistants use both, so both are answered here.
 */
const MODERN = ['2026-07-28'];
/** The last of these also had messages sent in bundles, which no assistant is known to do. */
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'];

const SERVER = { name: 'cinematic-studio', title: 'Cinematic Studio', version: '1.0.0' };
const CAPABILITIES = { tools: {} };

/** Far more than a long story in words. */
export const MAX_MESSAGE = 500_000;

const META = 'io.modelcontextprotocol/';
const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const UNKNOWN_METHOD = -32601;
const INVALID_PARAMS = -32602;
const HEADER_MISMATCH = -32020;
const UNSUPPORTED_VERSION = -32022;

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

class ProtocolError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly status = 400,
    readonly data?: unknown,
  ) {
    super(message);
  }
}

type Id = string | number | null;
const failed = (id: Id, { code, message, status, data }: ProtocolError) =>
  answer(status, { jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined && { data }) } });

/** A name that is not plain text comes wrapped: "=?base64?...?=". */
function unwrap(value: string | null): string | null {
  const wrapped = value?.match(/^=\?base64\?(.*)\?=$/)?.[1];
  if (wrapped === undefined) return value;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(wrapped), (letter) => letter.charCodeAt(0)));
  } catch {
    return null;
  }
}

/** Whether this request speaks the protocol without "initialize", and does so correctly. */
function isModern({ headers }: Request, method: string, params: Fields): boolean {
  const meta = isFields(params._meta) ? params._meta : {};
  const version = meta[`${META}protocolVersion`];
  const header = headers.get('MCP-Protocol-Version');
  if (method === 'initialize') return false;
  if (version === undefined) {
    if (header === null || LEGACY.includes(header)) return false;
    if (MODERN.includes(header)) throw new ProtocolError(INVALID_PARAMS, `Missing _meta "${META}protocolVersion"`);
    throw unsupported(header);
  }
  if (typeof version !== 'string' || !MODERN.includes(version)) throw unsupported(version);
  if (header !== version) throw new ProtocolError(HEADER_MISMATCH, 'MCP-Protocol-Version does not match the message');
  if (!isFields(meta[`${META}clientCapabilities`])) {
    throw new ProtocolError(INVALID_PARAMS, `Missing _meta "${META}clientCapabilities"`);
  }
  if (headers.get('Mcp-Method') !== method) {
    throw new ProtocolError(HEADER_MISMATCH, 'Mcp-Method does not match the message');
  }
  if (method === 'tools/call' && unwrap(headers.get('Mcp-Name')) !== params.name) {
    throw new ProtocolError(HEADER_MISMATCH, 'Mcp-Name does not match the message');
  }
  return true;
}

const unsupported = (requested: unknown) =>
  new ProtocolError(UNSUPPORTED_VERSION, 'Unsupported protocol version', 400, {
    supported: [...MODERN, ...LEGACY],
    requested: typeof requested === 'string' ? requested.slice(0, 40) : undefined,
  });

/** What may be remembered by the assistant, and for how long. It only changes when the studio does. */
const CACHE = { ttlMs: 5 * 60 * 1000, cacheScope: 'private' };

async function run(method: string, params: Fields, modern: boolean, studio: Studio, now: number): Promise<Fields> {
  // Older assistants take any other status for a broken connection, and do not read why.
  const wrong = modern ? 400 : 200;
  if (method === 'tools/list') return { tools, ...(modern && CACHE) };
  if (method === 'tools/call') {
    const { name, arguments: given = {} } = params;
    if (typeof name !== 'string') throw new ProtocolError(INVALID_PARAMS, 'Missing tool name', wrong);
    const result = await callTool(name, given, studio, now);
    if (!result) throw new ProtocolError(INVALID_PARAMS, `Unknown tool: ${name.slice(0, 40)}`, wrong);
    const images = result.images.map((data) => ({ type: 'image', data, mimeType: GLIMPSE.format }));
    return { content: [{ type: 'text', text: result.text }, ...images], isError: result.isError };
  }
  if (modern && method === 'server/discover') {
    return { supportedVersions: [...MODERN, ...LEGACY], capabilities: CAPABILITIES, instructions, ...CACHE };
  }
  if (!modern && method === 'initialize') {
    const { protocolVersion: asked } = params;
    const protocolVersion = typeof asked === 'string' && LEGACY.includes(asked) ? asked : LEGACY[0];
    return { protocolVersion, capabilities: CAPABILITIES, serverInfo: SERVER, instructions };
  }
  if (!modern && method === 'ping') return {};
  throw new ProtocolError(UNKNOWN_METHOD, 'Method not found', modern ? 404 : 200);
}

/** A page of another website must not talk to the studio from somebody's browser. */
function isForeign({ headers, url }: Request): boolean {
  const origin = headers.get('Origin');
  if (origin === null) return false;
  return !URL.canParse(origin) || new URL(origin).hostname !== new URL(url).hostname;
}

/** Answers an assistant that has already been let in. */
export async function handleMcp(request: Request, studio: Studio, now = Date.now()): Promise<Response> {
  if (isForeign(request)) return answer(403, { error: 'Not allowed from another website' });
  if (request.method !== 'POST') return answer(405, { error: 'Not allowed' }, { Allow: 'POST' });
  const message = await readJson(request, MAX_MESSAGE);
  if (message instanceof Response) return message;
  if (message === undefined) return failed(null, new ProtocolError(PARSE_ERROR, 'Not valid JSON'));
  if (!isFields(message) || message.jsonrpc !== '2.0') {
    return failed(null, new ProtocolError(INVALID_REQUEST, 'Expected one JSON-RPC message'));
  }
  const { id, method, params = {} } = message;
  // Something told, or an answer to a question: nothing here waits for either.
  if (id === undefined || method === undefined) return new Response(null, { status: 202 });
  if ((typeof id !== 'string' && typeof id !== 'number') || typeof method !== 'string') {
    return failed(null, new ProtocolError(INVALID_REQUEST, 'Expected an id and a method'));
  }
  try {
    if (!isFields(params)) throw new ProtocolError(INVALID_PARAMS, 'Expected params to be an object');
    const modern = isModern(request, method, params);
    const result = await run(method, params, modern, studio, now);
    const more = modern && { resultType: 'complete', _meta: { [`${META}serverInfo`]: SERVER } };
    return answer(200, { jsonrpc: '2.0', id, result: { ...result, ...more } });
  } catch (error) {
    if (error instanceof ProtocolError) return failed(id, error);
    throw error;
  }
}
