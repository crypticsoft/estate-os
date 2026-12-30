import assert from "node:assert/strict";
import { before, test } from "node:test";
import { and, eq, isNotNull, notInArray } from "drizzle-orm";
import type { Helper } from "./actions.ts";
import { openDb, type Db } from "./db.ts";
import * as s from "./schema.ts";
import { seed } from "./seed.ts";
import { at, letTimePass, plus, simulate } from "./simulate.ts";
import { openDueTickets, Refused, runAsAgent } from "./store.ts";

let db: Db;
let home: Awaited<ReturnType<typeof simulate>>;
const as = (helper: Helper, name: string, input: unknown = {}) => runAsAgent(db, helper, "ann", name, input) as Promise<any>;
const titles = (rows: { title: string }[]) => rows.map((r) => r.title);
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

before(async () => {
  db = await openDb();
  home = await simulate(db, "ann");
  // A second household whose records look alike.
  await seed(db, { key: "other", userId: "ben", name: "Other home" });
});

test("the estate has the size it says, and loading it twice adds nothing", async () => {
  await simulate(db, "ann");
  const count = (table: any) => db.$count(table, and(eq(table.householdId, home.householdId), eq(table.createdBy, "simulation")));
  assert.equal(await count(s.assets), home.counts.assets + 1, "one more was sold");
  assert.deepEqual([await count(s.vendors), await count(s.schedules), await count(s.renewals)], [home.counts.vendors, home.counts.schedules, home.counts.renewals]);
});

test("local times are right in winter and summer", () => {
  assert.deepEqual([at("2027-01-12", 9), at("2027-07-12", 9), at("2027-07-31", 22), at("2027-01-01", 0)], ["2027-01-12T14:00:00.000Z", "2027-07-12T13:00:00.000Z", "2027-08-01T02:00:00.000Z", "2027-01-01T05:00:00.000Z"]);
});

test("today's overview has every overdue ticket, worst first, and nothing else", async () => {
  assert.deepEqual(titles((await as("chief", "get_today")).overdue), home.overdue);
});

test("renewals respect the exact last day", async () => {
  for (const days of [30, 60, 61]) assert.deepEqual(titles(await as("scheduling", "list_renewals", { withinDays: days })), home.expiresBy(days), `${days} days`);
  assert.equal(home.expiresBy(30).length, 4);
});

test("look-alikes can be told apart", async () => {
  const find = async (text: string) => names((await as("chief", "search_records", { text })).assets);
  assert.equal((await find("guest house boiler"))[0], "Guest house boiler");
  assert.equal((await find("main house boiler"))[0], "Main house boiler");
  assert.equal((await find("XC60"))[0], "Volvo XC60");
  assert.deepEqual((await find("boiler")).sort(), ["Guest house boiler", "Main house boiler"]);
  assert.deepEqual((await find("winterize")).sort(), ["Dock", "Lawn sprinklers", "Pool heater"]);
  assert.deepEqual(names((await as("chief", "search_records", { text: "Northside" })).vendors).sort(), ["Northside Heating", "Northside Plumbing"]);
});

test("a sold asset never comes up", async () => {
  assert.deepEqual((await as("chief", "search_records", { text: "Jeep" })).assets, []);
  await assert.rejects(as("assets", "get_asset", { assetId: home.asset("jeep") }), Refused);
});

test("history has the right cost, vendor and order", async () => {
  const { history, openTickets } = await as("assets", "get_asset", { assetId: home.asset("boilerMain") });
  assert.equal(history.reduce((sum: number, h: any) => sum + h.costCents, 0), home.spentOn("boilerMain"));
  assert.deepEqual(history.map((h: any) => h.vendor), ["Northside Heating", "Northside Heating", "Northside Plumbing"]);
  assert.equal(history[0].happenedOn, home.lastService("boilerMain"));
  assert.deepEqual(titles(openTickets), ["Main boiler pressure is low"]);
});

test("a crowded calendar gives the first free hour, and refuses taken ones", async () => {
  const { open } = await as("scheduling", "check_availability", { from: home.monday });
  assert.equal(at(open[0].date, Number(open[0].startTime.slice(0, 2))), home.firstOpen);
  const visits = await as("scheduling", "list_visits", { from: home.monday, to: plus(home.monday, 6) });
  assert.deepEqual(titles(visits), home.visits);
  assert.match(visits[0].visit, /^Monday, .* 12:00\sPM to 1:00\sPM$/, "the household's own time, not UTC");
  assert.match(visits[1].visit, /^Thursday, .* 10:00\sAM to 11:00\sAM$/);
  assert.doesNotMatch(JSON.stringify([visits, await as("chief", "get_today")]), /visitStart|\dT\d\d:/);
  await assert.rejects(as("scheduling", "schedule_visit", { ticketId: home.gutterTicket, date: home.monday, startTime: "12:00" }), Refused);
});

test("a list or search that is cut short says so", async () => {
  const tickets = await as("tickets", "list_tickets");
  assert.equal(await db.$count(s.tickets, and(eq(s.tickets.householdId, home.householdId), notInArray(s.tickets.status, ["done", "skipped"]))), home.counts.openTickets);
  assert.equal(tickets.total, home.counts.openTickets, "the agent must learn there are more than 50 open tickets");
  assert.equal(tickets.tickets.length, 50);
  const search = await as("chief", "search_records", { text: "house" });
  assert.equal(search.assets.length, 10);
  assert.match(search.note, /10 assets.*more/, "the agent must learn that more records match");
});

test("a year of upkeep: one open ticket per schedule, nothing missed, nothing repeated", async () => {
  await openDueTickets(db);
  let closed = 0;
  for (let month = 0; month < 12; month++) {
    await letTimePass(db, home.householdId, 30);
    await openDueTickets(db);
    assert.equal(await openDueTickets(db), 0, "running twice adds nothing");
    const open = await db.select().from(s.tickets).where(and(eq(s.tickets.householdId, home.householdId), isNotNull(s.tickets.scheduleId), notInArray(s.tickets.status, ["done", "skipped"])));
    assert.equal(new Set(open.map((t) => t.scheduleId)).size, open.length, "one open ticket per schedule");
    const plans = await db.select().from(s.schedules).where(eq(s.schedules.householdId, home.householdId));
    for (const plan of plans.filter((p) => Date.parse(p.nextDue) < Date.now())) assert.ok(open.some((t) => t.scheduleId === plan.id), `${plan.title} is due but has no ticket`);
    for (const [i, ticket] of open.entries()) {
      const { nextDue } = await as("tickets", "close_ticket", { ticketId: ticket.id, outcome: i % 4 ? "done" : "skipped", note: "Simulated", costCents: 1000 });
      assert.ok(nextDue > ticket.dueOn!, `${ticket.title} moves forward`);
      closed++;
    }
  }
  assert.equal(await db.$count(s.timeline, and(eq(s.timeline.householdId, home.householdId), eq(s.timeline.createdBy, "tickets for ann"))), closed);
  assert.ok(closed > 30, `closed ${closed}`);
});

test("the other household is untouched", async () => {
  const theirs = await runAsAgent(db, "chief", "ben", "get_today", {});
  assert.doesNotMatch(JSON.stringify(theirs), /sim-/);
  assert.deepEqual(titles((theirs as any).overdue), ["Clean the gutters"]);
});

test("every asset can be listed, with a true total and without the sold one", async () => {
  const all = await as("chief", "list_assets");
  const listed = all.groups.flatMap((g: any) => g.assets);
  assert.deepEqual([all.total, listed.length], [home.counts.assets, home.counts.assets]);
  for (const g of all.groups) assert.equal(g.count, g.assets.length, g.type);
  assert.ok(!names(listed).includes("Jeep Wrangler"));
  const vehicles = await as("assets", "list_assets", { type: "vehicle" });
  assert.deepEqual(names(vehicles.groups[0].assets), ["Boston Whaler boat", "Ford F-150", "John Deere mower", "Volvo XC60", "Volvo XC90"]);
});

test("the overview names the household and counts its records", async () => {
  const today = await as("chief", "get_today");
  assert.equal(today.household, "Harbor House (simulated)");
  assert.deepEqual([today.records.assets, today.records.vendors], [home.counts.assets, home.counts.vendors]);
});
