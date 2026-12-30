import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { backUp, backupsFor, checkBackup, listBackups, restore } from "./backup.ts";
import { openDb } from "./db.ts";
import * as s from "./schema.ts";
import { seed } from "./seed.ts";

const root = mkdtempSync(join(tmpdir(), "estate-backup-"));
after(() => rmSync(root, { recursive: true }));
const hour = (n: number) => new Date(Date.UTC(2026, 0, 1, n));

test("damaged records can be put back, and the damaged ones are kept", async () => {
  const folder = join(root, "damaged");
  let db = await openDb(folder);
  const home = await seed(db, { key: "a", userId: "ann", name: "Home A" });
  const tickets = await db.$count(s.tickets);
  const copy = await backUp(db, folder);
  await db.insert(s.tickets).values({ householdId: home.householdId, createdBy: "t", source: "person", title: "Added after the copy" });
  await db.$client.close();
  writeFileSync(join(folder, "global", "pg_control"), "ruined");
  await assert.rejects(openDb(folder));
  const { counts, aside } = await restore(folder, copy);
  assert.equal(counts.tickets, tickets);
  assert.ok(existsSync(join(aside!, "global", "pg_control")));
  db = await openDb(folder);
  assert.equal(await db.$count(s.tickets), tickets);
  await db.insert(s.tickets).values({ householdId: home.householdId, createdBy: "t", source: "person", title: "Works again" });
  await db.$client.close();
});

test("a ruined copy is refused, and the current records stay put", async () => {
  const folder = join(root, "kept");
  const db = await openDb(folder);
  await seed(db, { key: "a", userId: "ann", name: "Home A" });
  const tickets = await db.$count(s.tickets);
  await db.$client.close();
  const bad = join(root, "bad.tar.gz");
  writeFileSync(bad, "not a copy");
  await assert.rejects(checkBackup(bad));
  await assert.rejects(restore(folder, bad));
  assert.equal(await (await openDb(folder)).$count(s.tickets), tickets);
  assert.ok(!existsSync(`${folder}-restoring`));
});

test("a copy that fails leaves nothing behind and clears nothing", async () => {
  const folder = join(root, "fails");
  const db = await openDb();
  await backUp(db, folder, hour(0));
  for (const dump of [async () => { throw new Error("disk full"); }, async () => new Blob(["junk"])])
    await assert.rejects(backUp({ $client: { dumpDataDir: dump } } as never, folder, hour(1)));
  assert.equal(readdirSync(backupsFor(folder)).length, 1);
});

test("the newest twelve and one a day for two weeks are kept, readable only by you", async () => {
  const folder = join(root, "tidy");
  const db = await openDb();
  await backUp(db, folder, hour(0));
  const [first] = listBackups(folder);
  assert.equal(statSync(first!.path).mode & 0o777, 0o600);
  assert.equal(first!.taken.toISOString(), hour(0).toISOString());
  // Stand-ins for a copy every six hours over twenty days; only their names matter here.
  for (let n = 6; n < 480; n += 6) writeFileSync(join(backupsFor(folder), `${hour(n).toISOString().replace(/[:.]/g, "-")}.tar.gz`), "");
  writeFileSync(join(backupsFor(folder), "my-own-copy.tar.gz"), "");
  await backUp(db, folder, hour(480));
  const kept = listBackups(folder).map((b) => b.name);
  assert.equal(new Set(kept.map((n) => n.slice(0, 10))).size, 14);
  assert.equal(kept.length, 12 + 10, "twelve recent ones cover four days, then ten more days");
  assert.ok(existsSync(join(backupsFor(folder), "my-own-copy.tar.gz")), "other files are left alone");
});
