import assert from "node:assert/strict";
import { test } from "node:test";
import { openDb } from "./db.ts";
import { chooseHome, openTestHome } from "./homes.ts";
import * as s from "./schema.ts";

test("each home has its own folder, and a typo never opens your own records", () => {
  assert.equal(chooseHome([]).folder, "data/household");
  assert.equal(chooseHome(["--simulated", "2"]).folder, "data/simulated");
  assert.deepEqual(chooseHome(["--simulated", "2"]).rest, ["2"]);
  const lake = chooseHome(["--", "--home", "Lake House", "--time-zone", "America/Phoenix"]);
  assert.equal(lake.folder, "data/homes/lake-house");
  assert.deepEqual(lake.test, { slug: "lake-house", name: "Lake House", timeZone: "America/Phoenix" });
  // A name can never reach outside its folder.
  assert.equal(chooseHome(["--home", "../../household"]).folder, "data/homes/household");
  for (const words of [["--homes", "Lake"], ["--home"], ["--home", "--simulated"], ["--home", "!!"], ["--home", "Backups"], ["--time-zone", "America/Phoenix"], ["--simulated", "--home", "Lake"], ["--home", "Lake", "--time-zone", "Mars/Base"]])
    assert.throws(() => chooseHome(words), Error, words.join(" "));
});

test("a new test home is empty apart from its manager, and keeps its time zone", async () => {
  const db = await openDb();
  const home = { slug: "lake-house", name: "Lake House", timeZone: "America/Phoenix" };
  assert.deepEqual(await openTestHome(db, "local-dev", home), { name: "Lake House", timeZone: "America/Phoenix", created: true });
  assert.deepEqual((await db.select().from(s.members)).map((m) => [m.userId, m.role]), [["local-dev", "manager"]]);
  for (const table of [s.vendors, s.assets, s.tickets, s.schedules, s.renewals, s.timeline, s.labels]) assert.equal(await db.$count(table), 0);
  assert.deepEqual(await openTestHome(db, "local-dev", { slug: "lake-house", name: "lake house" }), { name: "Lake House", timeZone: "America/Phoenix", created: false });
  await assert.rejects(openTestHome(db, "local-dev", { ...home, timeZone: "America/New_York" }), /already saved with the time zone America\/Phoenix/);
  assert.equal(await db.$count(s.members), 1);
});
