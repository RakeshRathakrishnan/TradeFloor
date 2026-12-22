import pg from "pg";
import { buildPoolConfig, databaseUrl } from "./config.js";

const { Pool } = pg;

// Keep JSON shapes stable for the client: dates stay YYYY-MM-DD, timestamps stay ISO-8601 UTC strings,
// and integer/float columns stay numbers (not strings).
pg.types.setTypeParser(1082, (value: string) => value);
pg.types.setTypeParser(1114, (value: string) => toIsoTimestamp(value, true));
pg.types.setTypeParser(1184, (value: string) => toIsoTimestamp(value, false));

function toIsoTimestamp(value: string, assumeUtc: boolean): string {
  const normalized = assumeUtc && !/[zZ]|[+-]\d{2}/.test(value) ? `${value.replace(" ", "T")}Z` : value;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

export interface Sql {
  query<T = any>(text: string, params?: unknown[]): Promise<{ rows: T[]; rowCount: number | null }>;
  many<T = any>(text: string, params?: unknown[]): Promise<T[]>;
  one<T = any>(text: string, params?: unknown[]): Promise<T | undefined>;
  exec(text: string, params?: unknown[]): Promise<number>;
}

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (!pool) {
    pool = new Pool(buildPoolConfig(databaseUrl()));
    pool.on("error", (err) => {
      console.error("Postgres pool error", err);
    });
  }
  return pool;
}

function wrap(queryable: {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>;
}): Sql {
  return {
    query: (text, params = []) => queryable.query(text, params),
    many: async (text, params = []) => (await queryable.query(text, params)).rows,
    one: async (text, params = []) => (await queryable.query(text, params)).rows[0],
    exec: async (text, params = []) => (await queryable.query(text, params)).rowCount ?? 0,
  };
}

export function db(): Sql {
  return wrap(getPool());
}

export async function withTransaction<T>(fn: (tx: Sql) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(wrap(client));
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackErr) {
      console.error("Postgres rollback failed", rollbackErr);
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function checkDatabase(): Promise<boolean> {
  try {
    await getPool().query("SELECT 1");
    return true;
  } catch (err) {
    console.error("Database health check failed", err);
    return false;
  }
}

export async function closePool(): Promise<void> {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}
