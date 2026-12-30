import assert from "node:assert/strict";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import { openDb } from "./db.ts";
import * as s from "./schema.ts";
import { seed } from "./seed.ts";
import { addHousehold, checkHouseholds, describeRequest, Refused, runAsAgent } from "./store.ts";
import { checkTimeZone, homeTime, momentAt, unusualTime } from "./time.ts";

const NY = "America/New_York";
const iso = (zone: string, date: string, time: string) => momentAt(zone, date, time)?.toISOString();

test("the household's clock becomes the right moment, on both sides of a clock change", () => {
  assert.equal(iso(NY, "2027-03-13", "09:00"), "2027-03-13T14:00:00.000Z");
  assert.equal(iso(NY, "2027-03-14", "09:00"), "2027-03-14T13:00:00.000Z");
  assert.equal(iso(NY, "2027-11-07", "09:00"), "2027-11-07T14:00:00.000Z");
  assert.equal(iso(NY, "2026-12-31", "23:30"), "2027-01-01T04:30:00.000Z");
  assert.equal(iso("Asia/Kolkata", "2027-07-01", "09:00"), "2027-07-01T03:30:00.000Z");
  assert.equal(iso("Australia/Sydney", "2027-01-05", "09:00"), "2027-01-04T22:00:00.000Z");
});

test("an hour the clocks skip doesn't exist, and a repeated one means the first", () => {
  assert.equal(iso(NY, "2027-03-14", "02:30"), undefined);
  assert.equal(iso(NY, "2027-11-07", "01:30"), "2027-11-07T05:30:00.000Z");
});

test("every hour of a year survives the round trip, in five zones", () => {
  for (const zone of [NY, "America/Los_Angeles", "Europe/London", "Asia/Kolkata", "Australia/Lord_Howe"])
    for (let at = Date.UTC(2027, 0, 1); at < Date.UTC(2028, 0, 1); at += 7 * 3_600_000) {
      const [date, time] = homeTime(zone, new Date(at)).split(" ") as [string, string];
      assert.equal(homeTime(zone, momentAt(zone, date, time)!), `${date} ${time}`, zone);
    }
});

test("unusual times are named, and ordinary ones aren't", () => {
  const check = (date: string, from: string, minutes: number) => { const start = momentAt(NY, date, from)!; return unusualTime(NY, start, new Date(start.getTime() + minutes * 60_000)); };
  assert.equal(check("2027-01-12", "09:00", 60), undefined);
  assert.equal(check("2027-01-12", "16:00", 60), undefined);
  assert.match(check("2027-01-12", "16:30", 60)!, /outside/);
  assert.match(check("2027-01-12", "03:00", 60)!, /outside/);
  assert.match(check("2027-01-12", "15:00", 720)!, /outside/);
  assert.equal(check("2027-01-16", "10:00", 60), "on a weekend");
  assert.match(check("2027-01-16", "19:00", 60)!, /weekend and outside/);
});

test("only a real place can be a time zone", () => {
  assert.equal(checkTimeZone("america/new_york"), NY);
  for (const bad of ["Mars/Base", "", "EST", "UTC", "+05:00", "Etc/GMT+5", "New York"]) assert.throws(() => checkTimeZone(bad), /Use a place name/, bad);
});

test("a home with a bad time zone can't be added, and one already saved stops the service", async () => {
  const db = await openDb();
  await assert.rejects(addHousehold(db, { name: "Bad", timeZone: "America/Boston", intakeAddress: "bad@intake.test" }), /not a time zone/);
  assert.equal(await db.$count(s.households), 0);
  const home = await seed(db, { key: "a", userId: "ann", name: "Home A" });
  await checkHouseholds(db);
  await db.update(s.households).set({ timeZone: "America/Boston" }).where(eq(s.households.id, home.householdId));
  await assert.rejects(checkHouseholds(db), /Home A: "America\/Boston" is not a time zone/);
});

test("the agent sends only home time, and the approval points out odd hours", async () => {
  const db = await openDb();
  const a = await seed(db, { key: "a", userId: "ann", name: "Home A" });
  const as = (name: string, input: unknown) => runAsAgent(db, "scheduling", "ann", name, input) as Promise<any>;
  const ask = (date: string, startTime: string) => describeRequest(db, "scheduling", "ann", "schedule_visit", { ticketId: a.ticketId, date, startTime });
  assert.match(await ask("2027-03-16", "14:00"), /March 16, 2027 at 2:00\sPM, until 3:00\sPM\?$/);
  assert.match(await ask("2027-03-20", "19:00"), /7:00\sPM.*Please check the time: it is on a weekend and outside the usual 9 AM to 5 PM\.$/);
  await assert.rejects(ask("2027-03-14", "02:30"), Refused);
  for (const bad of [{ start: "2027-03-16T14:00:00Z", end: "2027-03-16T15:00:00Z" }, { date: "2027-03-16", startTime: "14:00Z" }, { date: "2027-03-16", startTime: "2 PM" }]) await assert.rejects(as("schedule_visit", { ticketId: a.ticketId, ...bad }), Refused);
  await as("schedule_visit", { ticketId: a.ticketId, date: "2027-03-16", startTime: "14:00", durationMinutes: 90 });
  const [saved] = await db.select().from(s.tickets).where(eq(s.tickets.id, a.ticketId));
  assert.deepEqual([saved!.visitStart, saved!.visitEnd].map((x) => new Date(x!).toISOString()), ["2027-03-16T18:00:00.000Z", "2027-03-16T19:30:00.000Z"]);
  assert.doesNotMatch(JSON.stringify(await as("check_availability", { from: "2027-03-12" })), /T\d\d:|Z"/);
});
