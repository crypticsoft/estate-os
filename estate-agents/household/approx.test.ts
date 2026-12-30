// Dates people only half remember, and working out "next due" from the last time.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { dueDay, lastDay, pastDay, showDay } from "./approx.ts";
import { openDb, type Db } from "./db.ts";
import { seed } from "./seed.ts";
import { localDay, runAsAgent, runAsPerson } from "./store.ts";

let db: Db;
let car: string;
const see = (name: string, input: unknown = {}) => runAsPerson(db, "ann", name, input) as Promise<any>;
const view = () => see("view_binder", { assetId: car });

beforeEach(async () => {
  db = await openDb();
  await seed(db, { key: "home", userId: "ann", name: "Home" });
  car = (await see("save_record", { type: "vehicle", name: "Wagon" })).id;
});

test("a half-remembered date is filed under a day that is never shown", () => {
  assert.deepEqual(dueDay("2027-09"), { day: "2027-09-01", precision: "month" });
  assert.deepEqual(pastDay("2026-11", "2026-12-28"), { day: "2026-11-15", precision: "month" });
  assert.deepEqual(pastDay("~2022", "2026-12-28"), { day: "2022-07-01", precision: "about" });
  // This month, before the 15th: it has happened, so it can't be filed on a day still to come.
  assert.deepEqual(pastDay("2026-12", "2026-12-05"), { day: "2026-12-05", precision: "month" });
  assert.equal(lastDay("2028-02-01", "month"), "2028-02-29");
  assert.equal(showDay("2026-09-15", "month"), "Sep 2026");
  assert.equal(showDay("2022-07-01", "about"), "about 2022");
});

test("an oil change last done in November 2026 is next due in May 2027", async () => {
  const { said } = await see("save_routine", { assetId: car, title: "Oil change", days: 183, lastDone: "2026-11" });
  assert.match(said, /next due May 2027\.$/);
  const { routines, log } = await view();
  assert.deepEqual([routines[0].nextDue, routines[0].nextDuePrecision], ["2027-05-01", "month"]);
  assert.deepEqual([log[0].note, log[0].happenedOn, log[0].happenedOnPrecision], ["Oil change", "2026-11-15", "month"]);
  // Saving it again doesn't log it twice.
  await see("save_routine", { assetId: car, scheduleId: routines[0].id, title: "Oil change", days: 183, lastDone: "2026-11" });
  assert.equal((await view()).log.length, 1);
});

test("last done long ago is overdue, and a new record can carry it", async () => {
  const { id } = await see("save_record", { type: "system", template: "water_heater", name: "Water heater", installedOn: "~2018", routines: [{ title: "Flush the tank", days: 365, lastDone: "2024" }] });
  const { record, routines, log } = await see("view_binder", { assetId: id });
  assert.deepEqual([record.installedOn, record.installedOnPrecision], ["2018-07-01", "about"]);
  assert.deepEqual([routines[0].status, routines[0].nextDue, routines[0].nextDuePrecision], ["overdue", "2025-07-01", "year"]);
  assert.equal(log.length, 1);
});

test("a routine needs a next date or a last one, and the last can't be still to come", async () => {
  await assert.rejects(see("save_routine", { assetId: car, title: "Wash", days: 14 }), /next due, or when it was last done/);
  await assert.rejects(see("save_routine", { assetId: car, title: "Wash", days: 14, lastDone: "2099" }), /still to come/);
  assert.equal((await view()).routines.length, 0);
});

test("a month still to come isn't overdue, and logging old work never moves it back", async () => {
  await see("save_routine", { assetId: car, title: "Registration", yearly: true, nextDue: localDay("America/New_York").slice(0, 7) });
  let [routine] = (await view()).routines;
  assert.equal(routine.status, "soon");
  await see("log_work", { assetId: car, scheduleId: routine.id, happenedOn: "2019-03", note: "Old sticker" });
  [routine] = (await view()).routines;
  assert.equal(routine.nextDuePrecision, "month");
});

test("agents are told the date as it was said", async () => {
  await see("save_record", { type: "vehicle", assetId: car, name: "Wagon", installedOn: "~2022" });
  await see("save_routine", { assetId: car, title: "Oil change", days: 183, lastDone: "2026-11" });
  const asset = (await runAsAgent(db, "assets", "ann", "get_asset", { assetId: car })) as any;
  assert.equal(asset.asset.installedOn, "about 2022");
  assert.equal(asset.history[0].happenedOn, "Nov 2026");
  assert.equal(asset.routines[0].nextDue, "May 2027");
  assert.doesNotMatch(JSON.stringify(asset), /2022-07-01|2026-11-15|2027-05-01|Precision/);
  // An exact date an agent writes is exact.
  await runAsAgent(db, "assets", "ann", "save_asset", { assetId: car, name: "Wagon", type: "vehicle", installedOn: "2022-03-04" });
  assert.equal((await view()).record.installedOnPrecision, null);
});
