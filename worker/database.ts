import type { KeepRequest, SaveRequest, Stored, Version } from '../src/saving/messages';

/** The part of Cloudflare D1 used here. */
export interface Database {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<{ results: unknown[] }[]>;
}

interface Statement {
  bind(...values: unknown[]): Statement;
}

/** While somebody works, one earlier state is kept for about this much time. */
export const KEEP_EVERY = 10 * 60 * 1000;

const tables = [
  `CREATE TABLE IF NOT EXISTS cinematics (
    id TEXT PRIMARY KEY,
    rev INTEGER NOT NULL,
    data TEXT NOT NULL,
    changed_at INTEGER NOT NULL,
    save_id TEXT NOT NULL
  )`,
  // Earlier states, for version history (#19). "picked" marks those kept on purpose: because of a
  // choice between two versions, or before a change made by an assistant. They do not count
  // towards the ten minutes.
  `CREATE TABLE IF NOT EXISTS states (
    id TEXT PRIMARY KEY,
    cinematic_id TEXT NOT NULL,
    data TEXT NOT NULL,
    changed_at INTEGER NOT NULL,
    kept_at INTEGER NOT NULL,
    picked INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS states_by_cinematic ON states (cinematic_id, kept_at)',
  // What is in the file storage. It is counted here, because asking the storage itself takes long.
  `CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY,
    size INTEGER NOT NULL,
    type TEXT NOT NULL,
    added_at INTEGER NOT NULL
  )`,
];

const prepared = new WeakMap<Database, Promise<unknown>>();

/**
 * The tables are made on first use, because publishing has no step that could make them: a new
 * database, live or preview, then works without anybody setting it up by hand.
 */
async function ready(db: Database): Promise<void> {
  let making = prepared.get(db);
  if (!making) {
    making = db.batch(tables.map((sql) => db.prepare(sql)));
    prepared.set(db, making);
    making.catch(() => prepared.delete(db));
  }
  await making;
}

export async function rows<T>(db: Database, sql: string, ...values: unknown[]): Promise<T[]> {
  await ready(db);
  const [result] = await db.batch([db.prepare(sql).bind(...values)]);
  return (result?.results ?? []) as T[];
}

export const listVersions = (db: Database): Promise<Version[]> =>
  rows(db, 'SELECT id, rev, save_id AS saveId FROM cinematics');

export interface Summary {
  id: string;
  rev: number;
  name: string;
  description: string;
  /** In seconds. */
  duration: number;
  shots: number;
  changedAt: number;
}

/** What a list of cinematics says about each, newest change first. */
export const listSummaries = (db: Database): Promise<Summary[]> =>
  rows(
    db,
    `SELECT id, rev, changed_at AS changedAt, data ->> '$.name' AS name,
       data ->> '$.description' AS description, data ->> '$.duration' AS duration,
       json_array_length(data, '$.shots') AS shots
     FROM cinematics ORDER BY changed_at DESC`,
  );

export async function read(db: Database, id: string): Promise<Stored | undefined> {
  const [row] = await rows<Omit<Stored, 'data'> & { data: string }>(
    db,
    'SELECT id, rev, data, changed_at AS changedAt, save_id AS saveId FROM cinematics WHERE id = ?',
    id,
  );
  return row && { ...row, data: JSON.parse(row.data) };
}

/**
 * Stores a change, but only on top of the version it was made to. Returns undefined, having
 * changed nothing, when another version is stored by now.
 */
export async function save(
  db: Database,
  id: string,
  { baseRev, saveId, data, keepReplaced = false }: SaveRequest,
  now: number,
): Promise<Stored | undefined> {
  await ready(db);
  const text = JSON.stringify(data);
  const write =
    baseRev === 0
      ? [
          db
            .prepare(
              `INSERT INTO cinematics (id, rev, data, changed_at, save_id) VALUES (?, 1, ?, ?, ?)
               ON CONFLICT DO NOTHING RETURNING rev`,
            )
            .bind(id, text, now, saveId),
        ]
      : [
          db
            .prepare(
              `INSERT INTO states (id, cinematic_id, data, changed_at, kept_at, picked)
               SELECT ?1, id, data, changed_at, ?2, ?3 FROM cinematics
               WHERE id = ?4 AND rev = ?5 AND (?3 = 1 OR NOT EXISTS (
                 SELECT 1 FROM states WHERE cinematic_id = ?4 AND picked = 0 AND kept_at > ?6
               ))`,
            )
            .bind(crypto.randomUUID(), now, keepReplaced ? 1 : 0, id, baseRev, now - KEEP_EVERY),
          db
            .prepare(
              `UPDATE cinematics SET rev = rev + 1, data = ?, changed_at = ?, save_id = ?
               WHERE id = ? AND rev = ? RETURNING rev`,
            )
            .bind(text, now, saveId, id, baseRev),
        ];
  // A batch is one transaction: the earlier state and the change are stored together or not at all.
  const results = await db.batch(write);
  const [row] = (results.at(-1)?.results ?? []) as { rev: number }[];
  return row && { id, rev: row.rev, data, changedAt: now, saveId };
}

/** Keeps the version that was not picked when a cinematic was changed in two places. */
export async function keep(
  db: Database,
  id: string,
  { stateId, data }: KeepRequest,
  now: number,
): Promise<void> {
  await rows(
    db,
    `INSERT INTO states (id, cinematic_id, data, changed_at, kept_at, picked)
     VALUES (?1, ?2, ?3, ?4, ?4, 1) ON CONFLICT DO NOTHING`,
    stateId,
    id,
    JSON.stringify(data),
    now,
  );
}
