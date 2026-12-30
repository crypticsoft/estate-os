// Copies of the saved records, so a damaged folder or a bad day can be undone.
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "./db.ts";

const EVERY = 30 * 60_000;
const KEEP_RECENT = 12;
const KEEP_DAYS = 14;
const NAME = /^(\d{4}-\d{2}-\d{2})T\d{2}-\d{2}-\d{2}-\d{3}Z\.tar\.gz$/;

export const backupsFor = (folder: string) => join(dirname(folder), "backups", basename(folder));
const stamp = (now: Date) => now.toISOString().replace(/[:.]/g, "-");

/** Newest first. Half-written files have other names, so they never show up here. */
export function listBackups(folder: string) {
  const home = backupsFor(folder);
  if (!existsSync(home)) return [];
  return readdirSync(home).filter((name) => NAME.test(name)).sort().reverse().map((name) => ({ name, path: join(home, name), taken: new Date(name.replace(/T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z.*/, "T$1:$2:$3.$4Z")), size: statSync(join(home, name)).size }));
}

export type Counts = { assets: number; tickets: number; timeline: number };

/** Opens the records and reads the main tables. Anything damaged enough to matter fails here. */
async function readable(client: PGlite): Promise<Counts> {
  const { rows } = await client.query<Counts>("select (select count(*)::int from estate.assets) assets, (select count(*)::int from estate.tickets) tickets, (select count(*)::int from estate.timeline) timeline, (select count(*)::int from estate.households) households");
  return { assets: rows[0]!.assets, tickets: rows[0]!.tickets, timeline: rows[0]!.timeline };
}

/** Opens a copy in memory only, so checking can't change it. */
export async function checkBackup(path: string) {
  const client = new PGlite({ loadDataDir: new Blob([readFileSync(path)]) });
  try {
    return await readable(client);
  } finally {
    await client.close().catch(() => {});
  }
}

/** The newest few, plus the last one from each recent day. */
function tidy(folder: string) {
  const all = listBackups(folder);
  const days = new Map<string, string>();
  for (const { name } of all) if (!days.has(name.slice(0, 10))) days.set(name.slice(0, 10), name);
  const keep = new Set([...all.slice(0, KEEP_RECENT).map((b) => b.name), ...[...days.values()].slice(0, KEEP_DAYS)]);
  for (const b of all) if (!keep.has(b.name)) rmSync(b.path);
}

/** Saves one copy. It only counts, and older ones are only cleared, once it has been opened and read. */
export async function backUp(db: Db, folder: string, now = new Date()) {
  const home = backupsFor(folder);
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const path = join(home, `${stamp(now)}.tar.gz`);
  const partial = `${path}.partial`;
  try {
    const copy = Buffer.from(await (await db.$client.dumpDataDir("gzip")).arrayBuffer());
    const file = openSync(partial, "w", 0o600);
    try {
      for (let done = 0; done < copy.length; ) done += writeSync(file, copy, done);
      fsyncSync(file);
    } finally {
      closeSync(file);
    }
    await checkBackup(partial);
    renameSync(partial, path);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
  tidy(folder);
  return path;
}

/** Backs up now and every half hour. A failure is reported, and never stops the service. */
export async function keepBackups(db: Db, folder: string, every = EVERY) {
  let running = false;
  const step = async () => {
    if (running) return;
    running = true;
    await backUp(db, folder).catch((error) => console.error(`[backup] No copy was made: ${(error as Error).message}`));
    running = false;
  };
  await step();
  const timer = setInterval(step, every);
  timer.unref();
  return () => clearInterval(timer);
}

/** Puts a copy back. The current records are moved aside, never deleted. The caller must hold the folder's lock. */
export async function restore(folder: string, path: string, now = new Date()) {
  const fresh = `${folder}-restoring`;
  rmSync(fresh, { recursive: true, force: true });
  try {
    const client = new PGlite({ dataDir: fresh, loadDataDir: new Blob([readFileSync(path)]) });
    await client.waitReady;
    await client.close();
    // Opened again from disk, because that is what the service will do.
    const again = new PGlite(fresh);
    const counts = await readable(again);
    await again.close();
    const aside = existsSync(folder) ? `${folder}-before-${stamp(now)}` : undefined;
    if (aside) renameSync(folder, aside);
    renameSync(fresh, folder);
    return { counts, aside };
  } catch (error) {
    rmSync(fresh, { recursive: true, force: true });
    throw error;
  }
}
