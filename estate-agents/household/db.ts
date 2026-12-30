import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import * as schema from "./schema.ts";

/** A folder path for saved data, or nothing for a throwaway in-memory database. */
export async function openDb(folder?: string) {
  const db = drizzle(new PGlite(folder), { schema });
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("./migrations", import.meta.url)) });
  return db;
}
export type Db = Awaited<ReturnType<typeof openDb>>;
