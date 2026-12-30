// Adding, moving and canceling visits from the calendar page.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { eq } from "drizzle-orm";
import { openDb, type Db } from "./db.ts";
import * as s from "./schema.ts";
import { seed } from "./seed.ts";
import { plus, simulate } from "./simulate.ts";
import { runAsAgent, runAsPerson } from "./store.ts";

let db: Db;
let home: Awaited<ReturnType<typeof simulate>>;
let friday: string;
const see = (name: string, input: unknown = {}, user = "ann") => runAsPerson(db, user, name, input) as Promise<any>;
const on = async (date: string) => (await see("view_calendar", { from: date, to: date })).visits;

before(async () => {
  db = await openDb();
  home = await simulate(db, "ann");
  friday = plus(home.monday, 11);
  await seed(db, { key: "other", userId: "ben", name: "Other home" });
});

test("a visit can be booked for an open ticket, moved, and canceled", async () => {
  const [ticket] = (await see("view_bookable")).tickets;
  const time = { ticketId: ticket.id, durationMinutes: 90 };
  assert.match((await see("save_visit", { ...time, date: friday, startTime: "10:00" })).said, /^Visit booked: ".*", Friday, .* at 10:00 AM\./);
  assert.deepEqual((await on(friday)).map((v: any) => [v.id, v.pieces]), [[ticket.id, [{ date: friday, from: 600, to: 690 }]]]);
  assert.ok(!(await see("view_bookable")).tickets.some((t: any) => t.id === ticket.id));
  // It may overlap its own old time.
  assert.match((await see("save_visit", { ...time, date: friday, startTime: "10:30" })).said, /^Visit moved: .* at 10:30 AM\./);
  assert.match((await see("cancel_visit", { ticketId: ticket.id })).said, /^Visit canceled: .* Its ticket is still open\./);
  assert.deepEqual(await on(friday), []);
  assert.ok((await see("view_bookable")).tickets.some((t: any) => t.id === ticket.id));
  await assert.rejects(see("cancel_visit", { ticketId: ticket.id }), /already off the calendar/);
});

test("new work gets its own ticket, and a taken time leaves nothing behind", async () => {
  const visit = { title: "Tune the piano", date: friday, startTime: "13:00", durationMinutes: 60 };
  const { said } = await see("save_visit", { ...visit, vendorId: home.vendor("heat") });
  assert.match(said, /The vendor has not been told\./);
  const count = await db.$count(s.tickets);
  await assert.rejects(see("save_visit", { ...visit, title: "Second at the same time", startTime: "13:30" }), /already taken/);
  assert.equal(await db.$count(s.tickets), count);
  const both = await Promise.allSettled(["One", "Two"].map((title) => see("save_visit", { ...visit, title, startTime: "15:00" })));
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
});

test("the form says what is wrong with a time before it is saved", async () => {
  const check = (date: string, startTime: string) => see("check_visit", { date, startTime, durationMinutes: 60 });
  assert.deepEqual(await check(friday, "09:00"), { warnings: [] });
  assert.match((await check(home.monday, "09:00")).problem, /already taken/);
  assert.match((await check("2026-01-02", "09:00")).problem, /already passed/);
  assert.match((await check("2027-03-14", "02:30")).problem, /clocks go forward/);
  assert.match((await check(plus(friday, 1), "19:00")).warnings[0], /on a weekend and outside the usual/);
});

test("only this home's manager can change visits, and agents can't use these", async () => {
  const [visit] = await on(home.monday);
  await assert.rejects(see("cancel_visit", { ticketId: visit.id }, "ben"));
  await assert.rejects(runAsAgent(db, "scheduling", "ann", "cancel_visit", { ticketId: visit.id }));
  await assert.rejects(see("save_visit", { ticketId: visit.id, title: "Both", date: friday, startTime: "09:00" }), /Choose a ticket/);
  await db.update(s.members).set({ role: "operator" }).where(eq(s.members.userId, "ann"));
  await assert.rejects(see("cancel_visit", { ticketId: visit.id }), /Only the manager/);
  await assert.rejects(see("save_visit", { ticketId: visit.id, date: friday, startTime: "09:00" }), /Only the manager/);
  assert.equal((await see("view_calendar", { from: friday, to: friday })).canBook, false);
  await db.update(s.members).set({ role: "manager" }).where(eq(s.members.userId, "ann"));
  assert.equal((await on(home.monday)).length, 1);
});
