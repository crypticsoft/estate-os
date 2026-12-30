// The daily check-in.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { openDb, type Db } from "./db.ts";
import * as s from "./schema.ts";
import { seed } from "./seed.ts";
import { at, plus, simulate } from "./simulate.ts";
import { runAsPerson } from "./store.ts";

let db: Db;
let home: Awaited<ReturnType<typeof simulate>>;
const see = (name: string, input: unknown = {}, user = "ann") => runAsPerson(db, user, name, input) as Promise<any>;
const day = (n: number) => plus(home.today, n);
before(async () => {
  db = await openDb();
  home = await simulate(db, "ann");
  await seed(db, { key: "other", userId: "ben", name: "Other home" });
});

test("it gathers a week of visits, and keeps today's until the day is over", async () => {
  const by = { householdId: home.householdId, createdBy: "test", status: "scheduled" as const, source: "person" as const };
  await db.insert(s.tickets).values([
    { ...by, title: "Just after midnight", visitStart: at(home.today, 0), visitEnd: new Date(Date.parse(at(home.today, 0)) + 60_000).toISOString() },
    { ...by, title: "Yesterday", visitStart: at(day(-1), 9), visitEnd: at(day(-1), 10) },
    { ...by, title: "In six days", visitStart: at(day(6), 9), visitEnd: at(day(6), 10) },
    { ...by, title: "In seven days", visitStart: at(day(7), 9), visitEnd: at(day(7), 10) },
  ]);
  const titles = (await see("view_today")).visits.map((v: any) => v.title);
  assert.ok(titles.includes("Just after midnight") && titles.includes("In six days"));
  assert.ok(!titles.includes("Yesterday") && !titles.includes("In seven days"));
});

test("routine care, jobs and endings are listed once each, soonest first", async () => {
  const today = await see("view_today");
  assert.deepEqual(today.care.slice(0, 2).map((c: any) => [c.title, c.item, c.status]), [["Generator load test", "Backup generator", "soon"], ["Fire alarm test", "Fire alarm panel", "soon"]]);
  assert.ok(today.care.every((c: any) => c.nextDue <= day(30)));
  assert.equal(today.jobs.overdue, home.overdue.length);
  assert.equal(today.jobs.list[0].title, home.overdue[0]);
  assert.ok(today.jobs.list.length <= 6 && today.jobs.total >= today.jobs.list.length);
  assert.deepEqual([today.ending[0].title, today.ending[0].ended], ["F-150 registration", true]);
  assert.ok(!today.ending.some((e: any) => e.title === "Hot tub warranty"));
});

test("mail says who really sent it, and other homes stay out", async () => {
  const by = { householdId: home.householdId, createdBy: "test", direction: "in" as const, body: "x", status: "to_triage" as const, vendorId: home.vendor("heat") };
  await db.insert(s.messages).values([{ ...by, address: "office@heat.test", subject: "Quote", knownSender: true }, { ...by, address: "office@heat.test", subject: "New bank account", knownSender: false, paymentWarning: true }]);
  const { mail, waiting } = await see("view_today");
  assert.equal(waiting.emails, 2);
  const senders = Object.fromEntries(mail.latest.map((m: any) => [m.subject, m.vendor]));
  assert.deepEqual(senders, { Quote: "Northside Heating", "New bank account": null });
  const other = await see("view_today", {}, "ben");
  assert.deepEqual([other.home, other.mail.latest, other.visits], ["Other home", [], []]);
});
