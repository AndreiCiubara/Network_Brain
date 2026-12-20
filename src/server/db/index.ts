import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { type BetterSQLite3Database, drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "@/server/db/schema";

export type DB = BetterSQLite3Database<typeof schema>;

export const MIGRATIONS_DIR = path.join(process.cwd(), "drizzle");
export const DEFAULT_DB_PATH = path.join(process.cwd(), "data", "network.db");

/** Open a database (file path or ":memory:") and apply pending migrations. */
export function openDb(file: string = process.env.DB_PATH ?? DEFAULT_DB_PATH): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  return db;
}

// Reuse one connection across Next.js hot reloads.
const globalForDb = globalThis as unknown as { __networkDb?: DB };

export function getDb(): DB {
  if (!globalForDb.__networkDb) globalForDb.__networkDb = openDb();
  return globalForDb.__networkDb;
}
