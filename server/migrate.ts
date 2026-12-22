import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { getPool } from "./db.js";

const ADVISORY_LOCK_KEY = 81422191;

function migrationsDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [path.join(here, "migrations"), path.join(here, "../server/migrations")];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Could not find SQL migrations. Looked in: ${candidates.join(", ")}`);
}

/** Apply pending SQL migrations. Safe to run on every boot and from `npm run migrate`. */
export async function migrate(): Promise<string[]> {
  const client = await getPool().connect();
  const applied: string[] = [];
  try {
    await client.query("SELECT pg_advisory_lock($1)", [ADVISORY_LOCK_KEY]);
    await client.query("CREATE SCHEMA IF NOT EXISTS tradefloor");
    await client.query(`
      CREATE TABLE IF NOT EXISTS tradefloor.schema_migrations (
        filename text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const files = fs
      .readdirSync(migrationsDir())
      .filter((name) => name.endsWith(".sql"))
      .sort();

    for (const filename of files) {
      const sql = fs.readFileSync(path.join(migrationsDir(), filename), "utf8");
      const checksum = crypto.createHash("sha256").update(sql).digest("hex");
      const existing = await client.query<{ checksum: string }>(
        "SELECT checksum FROM tradefloor.schema_migrations WHERE filename = $1",
        [filename]
      );
      if (existing.rows[0]) {
        if (existing.rows[0].checksum !== checksum) {
          throw new Error(
            `Migration ${filename} changed after it was applied. Add a new migration file instead of editing it.`
          );
        }
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO tradefloor.schema_migrations (filename, checksum) VALUES ($1, $2)", [
          filename,
          checksum,
        ]);
        await client.query("COMMIT");
        applied.push(filename);
      } catch (err) {
        try {
          await client.query("ROLLBACK");
        } catch {
          // The connection may already be aborted.
        }
        throw err;
      }
    }
    return applied;
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [ADVISORY_LOCK_KEY]);
    } catch {
      // Unlock on a failed connection is best-effort.
    }
    client.release();
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  const { loadEnvFile } = await import("./envfile.js");
  const { closePool } = await import("./db.js");
  loadEnvFile();
  try {
    const applied = await migrate();
    if (applied.length === 0) console.log("Migrations already up to date.");
    else console.log(`Applied migrations: ${applied.join(", ")}`);
    await closePool();
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    try {
      await closePool();
    } catch {
      // Ignore pool shutdown errors on the failure path.
    }
    process.exit(1);
  }
}
