import assert from "node:assert/strict";
import { before, test } from "node:test";
import { todayText } from "../agent/lib/today-text.ts";
import { openDb, type Db } from "./db.ts";
import { simulate } from "./simulate.ts";
import { householdToday, Refused, runAsAgent } from "./store.ts";

let db: Db;
const as = (name: string, input: unknown) => runAsAgent(db, "scheduling", "ann", name, input) as Promise<any>;
before(async () => {
  db = await openDb();
  await simulate(db, "ann");
});

test("the dates people mean are right on every day of the week, and over New Year", () => {
  const nextWeek = (day: string) => /Next week: (\S+) to (\S+)/.exec(todayText(day))!.slice(1);
  assert.deepEqual(nextWeek("2026-12-26"), ["2026-12-28", "2027-01-03"], "Saturday");
  assert.deepEqual(nextWeek("2026-12-27"), ["2026-12-28", "2027-01-03"], "Sunday");
  assert.deepEqual(nextWeek("2026-12-28"), ["2027-01-04", "2027-01-10"], "Monday");
  assert.match(todayText("2026-12-26"), /^Today is Saturday, December 26, 2026 \(2026-12-26\)/);
  assert.match(todayText("2026-12-27"), /This week: 2026-12-27 to 2026-12-27/);
});

test("looking for visits in the past is refused, with today's date, not answered with none", async () => {
  const today = await householdToday(db, "ann");
  await assert.rejects(as("list_visits", { from: "2024-05-23", to: "2024-05-29" }), (e: Error) => e instanceof Refused && e.message.includes(today));
  await assert.rejects(as("list_visits", { from: "2099-01-02", to: "2099-01-01" }), Refused);
});

test("asking for open times from a past date starts from today", async () => {
  assert.deepEqual(await as("check_availability", { from: "2024-05-23" }), await as("check_availability", { from: await householdToday(db, "ann") }));
});
