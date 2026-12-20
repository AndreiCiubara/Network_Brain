import { DEFAULT_DB_PATH, openDb } from "@/server/db";

// openDb applies any pending migrations from /drizzle.
openDb();
console.log(`Migrations applied to ${process.env.DB_PATH ?? DEFAULT_DB_PATH}`);
