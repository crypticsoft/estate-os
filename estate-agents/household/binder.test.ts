// The binder: details, mileage, routine care, the maintenance log and warranties.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { openDb, type Db } from "./db.ts";
import * as s from "./schema.ts";
import { seed } from "./seed.ts";
import { plus, simulate } from "./simulate.ts";
import { TEMPLATES } from "./templates.ts";
import { openDueTickets, runAsAgent, runAsPerson } from "./store.ts";

let db: Db;
let home: Awaited<ReturnType<typeof simulate>>;
let car: string;
const see = (name: string, input: unknown = {}, user = "ann") => runAsPerson(db, user, name, input) as Promise<any>;
const binder = () => see("view_binder", { assetId: car });
const day = (n: number) => plus(home.today, n);
const oil = (more: object = {}) => see("save_routine", { assetId: car, title: "Oil change", days: 180, everyMiles: 5000, nextDue: day(100), nextDueMiles: 43200, ...more });

beforeEach(async () => {
  db = await openDb();
  home = await simulate(db, "ann");
  car = home.asset("xc60");
  await seed(db, { key: "other", userId: "ben", name: "Other home" });
});

test("a vehicle keeps its VIN and details, and a mistyped VIN is refused", async () => {
  const { id } = await see("save_record", { type: "vehicle", name: "Old wagon", year: 2004, make: "Volvo", vin: "yv1sw 58d-942123456", plate: "ABC 123" });
  const { record: vehicle } = await see("view_binder", { assetId: id });
  assert.deepEqual([vehicle.vin, vehicle.year, vehicle.plate, vehicle.mileage], ["YV1SW58D942123456", 2004, "ABC 123", null]);
  for (const vin of ["YV1SW58D94212345O", "YV1SW58D9421234567"]) await assert.rejects(see("save_record", { type: "vehicle", name: "x", vin }), /17 letters and numbers/);
  // The form sends every field, so an empty one is cleared.
  await see("save_record", { type: "vehicle", assetId: id, name: "Old wagon" });
  assert.equal((await see("view_binder", { assetId: id })).record.plate, null);
  await assert.rejects(see("add_mileage", { assetId: home.asset("boilerMain"), mileage: 5, happenedOn: home.today }), /isn't a vehicle/);
  // Sold ones stay out of the list.
  assert.ok(!(await see("view_binders")).records.some((v: any) => v.name === "Jeep Wrangler"));
});

test("a car added with many miles isn't overdue at once", async () => {
  const { id } = await see("save_record", { type: "vehicle", name: "Old truck", mileage: 120000, routines: [{ title: "Oil change", days: 183, everyMiles: 5000, nextDue: day(183), nextDueMiles: 125000 }] });
  const got = await see("view_binder", { assetId: id });
  assert.deepEqual([got.record.mileage, got.routines[0].status], [120000, "later"]);
  // Also when the only other reading is from the same day.
  for (const mileage of [12000, 1200000]) await assert.rejects(see("add_mileage", { assetId: id, mileage, happenedOn: home.today }), /doesn't fit/);
  await see("add_mileage", { assetId: id, mileage: 119990, happenedOn: home.today });
  await assert.rejects(see("save_record", { type: "area", name: "Yard", mileage: 5 }), /Only a vehicle/);
});

test("mileage is the highest reading, and one that can't be right is refused", async () => {
  assert.equal((await binder()).record.mileage, 38200);
  await see("add_mileage", { assetId: car, mileage: 39000, happenedOn: home.today });
  assert.deepEqual([(await binder()).record.mileage, (await binder()).record.mileageOn], [39000, home.today]);
  await assert.rejects(see("add_mileage", { assetId: car, mileage: 3900, happenedOn: home.today }), /doesn't fit/);
  await assert.rejects(see("add_mileage", { assetId: car, mileage: 90000, happenedOn: day(-10) }), /doesn't fit/);
  await assert.rejects(see("add_mileage", { assetId: car, mileage: 40000, happenedOn: day(1) }), /hasn't happened/);
  // An older reading from a paper binder is fine.
  await see("log_work", { assetId: car, note: "New battery", happenedOn: day(-100), mileage: 35000 });
  assert.equal((await binder()).record.mileage, 39000);
});

test("a routine is due by date or miles, whichever comes first, with one ticket", async () => {
  await oil();
  const mine = () => db.select().from(s.tickets).where(and(eq(s.tickets.assetId, car), eq(s.tickets.title, "Oil change")));
  await openDueTickets(db);
  assert.equal((await binder()).routines[0].status, "later");
  assert.equal((await mine()).length, 0);
  await see("add_mileage", { assetId: car, mileage: 42800, happenedOn: home.today });
  assert.equal((await binder()).routines[0].status, "soon");
  await openDueTickets(db);
  await openDueTickets(db);
  assert.deepEqual((await mine()).map((t) => [t.status, t.dueOn]), [["new", day(14)]]);
  await see("add_mileage", { assetId: car, mileage: 43300, happenedOn: home.today });
  assert.equal((await binder()).routines[0].status, "overdue");
  assert.equal((await see("view_binders")).records.find((v: any) => v.id === car).next.title, "Oil change");

  const scheduleId = (await binder()).routines[0].id;
  const done = await see("log_work", { assetId: car, scheduleId, note: "Oil change", happenedOn: home.today, mileage: 43350, costCents: 9500 });
  assert.match(done.said, /next due .* or at 48,350 miles/);
  assert.deepEqual((await mine()).map((t) => t.status), ["done"]);
  const [routine] = (await binder()).routines;
  assert.deepEqual([routine.nextDue, routine.nextDueMiles, routine.status], [day(180), 48350, "later"]);
  // Adding an old receipt later doesn't pull it back.
  await see("log_work", { assetId: car, scheduleId, note: "Oil change", happenedOn: day(-300) });
  assert.equal((await binder()).routines[0].nextDue, day(180));
});

test("finishing the ticket also starts the routine over, by date and miles", async () => {
  await oil({ nextDue: day(3) });
  await openDueTickets(db);
  const [ticket] = await db.select().from(s.tickets).where(and(eq(s.tickets.assetId, car), eq(s.tickets.title, "Oil change")));
  await runAsAgent(db, "tickets", "ann", "close_ticket", { ticketId: ticket!.id, outcome: "done", note: "Done" });
  const [routine] = (await binder()).routines;
  assert.deepEqual([routine.nextDue, routine.nextDueMiles], [day(180), 43200]);
});

test("work can carry a warranty, which ends by date or miles, and is never open-ended by mistake", async () => {
  await see("log_work", { assetId: car, note: "New alternator", happenedOn: home.today, costCents: 62000, vendorId: home.vendor("auto"), warranty: { title: "Alternator", covers: "Part and labor", expiresOn: day(700), expiresMiles: 38000 } });
  await see("save_warranty", { assetId: car, title: "Muffler", lifetime: true });
  const { warranties, log } = await binder();
  const alternator = warranties.find((w: any) => w.title === "Alternator"), muffler = warranties.find((w: any) => w.title === "Muffler");
  assert.equal(alternator.entryId, log[0].id);
  assert.deepEqual([alternator.vendor, alternator.ended, muffler.ended, muffler.expiresOn], ["Harbor Motors", true, false, null]);
  await assert.rejects(see("save_warranty", { assetId: car, title: "Belt" }), /end date or mileage, or mark it as lifetime/);
  await assert.rejects(see("save_warranty", { assetId: car, title: "Belt", lifetime: true, expiresOn: day(9) }), /mark it as lifetime/);
  // One without an end date doesn't upset the pages that list renewals by date.
  await see("view_calendar", { from: home.today, to: day(30) });
  await runAsAgent(db, "chief", "ann", "get_today", {});
  // Taking out the work takes out its warranty, and leaves both in the records.
  await see("remove_from_binder", { assetId: car, kind: "entry", id: log[0].id });
  assert.deepEqual((await binder()).warranties.map((w: any) => w.title), ["Muffler"]);
  assert.equal(await db.$count(s.renewals, eq(s.renewals.title, "Alternator")), 1);
});

test("a failed save leaves nothing behind", async () => {
  const before = (await binder()).log.length;
  await assert.rejects(see("log_work", { assetId: car, note: "New tires", happenedOn: home.today, warranty: { title: "Tires", lifetime: true, vendorId: "nobody" } }), /No vendor/);
  assert.equal((await binder()).log.length, before);
});

test("homes are kept apart, and only the manager changes the vehicle or its routines", async () => {
  await assert.rejects(see("view_binder", { assetId: car }, "ben"), /No record/);
  await assert.rejects(see("log_work", { assetId: car, note: "x", happenedOn: home.today }, "ben"), /No record/);
  await oil();
  const line = (await binder()).routines[0].id;
  await assert.rejects(see("remove_from_binder", { assetId: "other-car", kind: "routine", id: line }, "ben"), /No routine/);
  await db.insert(s.members).values({ householdId: home.householdId, createdBy: "test", userId: "sam", role: "operator" });
  assert.equal((await see("view_binder", { assetId: car }, "sam")).canEdit, false);
  await see("add_mileage", { assetId: car, mileage: 38300, happenedOn: home.today }, "sam");
  await assert.rejects(see("save_record", { type: "vehicle", assetId: car, name: "Mine" }, "sam"), /Only the manager/);
  await assert.rejects(see("save_routine", { assetId: car, title: "Wash", days: 14, nextDue: day(3) }, "sam"), /Only the manager/);
});

test("the agent sees the binder and can start a routine over, but can't use the page's own actions", async () => {
  await oil();
  const got = (await runAsAgent(db, "assets", "ann", "get_asset", { assetId: car })) as any;
  assert.equal(got.routines[0].title, "Oil change");
  assert.match(got.routines[0].nextDue, / or at 43,200 miles, whichever comes first$/);
  await runAsAgent(db, "assets", "ann", "log_service", { assetId: car, note: "Oil change", happenedOn: home.today, mileage: 40000, scheduleId: got.routines[0].id });
  assert.equal((await binder()).routines[0].nextDueMiles, 45000);
  // Left out, it is asked for, and nothing is saved until then.
  const log = (more: object) => runAsAgent(db, "assets", "ann", "log_service", { assetId: car, note: "New wipers", happenedOn: home.today, ...more });
  const count = (await binder()).log.length;
  await assert.rejects(log({}), /Not saved yet.*Oil change = /);
  assert.equal((await binder()).log.length, count);
  await log({ scheduleId: "none" });
  assert.equal((await binder()).log.length, count + 1);
  assert.equal((await binder()).routines[0].nextDueMiles, 45000);
  const boiler = (await runAsAgent(db, "assets", "ann", "get_asset", { assetId: home.asset("boilerMain") })) as any;
  assert.ok(!("vin" in boiler.asset));
  await assert.rejects(runAsAgent(db, "assets", "ann", "remove_from_binder" as any, {}));
});

test("an area of the house starts with its routines, and keeps water readings", async () => {
  const { id } = await see("save_record", { type: "area", name: "Whole-house water", routines: [{ title: "Check pressure and solids", days: 91, nextDue: day(5) }] });
  const log = (more: object) => see("log_work", { assetId: id, note: "Water check", happenedOn: home.today, ...more });
  const scheduleId = (await see("view_binder", { assetId: id })).routines[0].id;
  await log({ pressurePsi: 62, tdsPpm: 180, scheduleId });
  await log({ pressurePsi: 85, happenedOn: day(-200) });
  const got = await see("view_binder", { assetId: id });
  assert.deepEqual(got.water.map((w: any) => [w.pressurePsi, w.tdsPpm]), [[62, 180], [85, null]]);
  assert.equal(got.routines[0].nextDue, day(91));
  assert.equal(((await runAsAgent(db, "assets", "ann", "get_asset", { assetId: id })) as any).waterChecks.length, 2);
  await assert.rejects(log({ mileage: 5 }), /no mileage/);
  await assert.rejects(see("save_routine", { assetId: id, title: "x", days: 30, everyMiles: 100, nextDueMiles: 5, nextDue: day(9) }), /no mileage/);
});

test("seasonal care keeps its date, whether it is done early or late", async () => {
  const ac = home.asset("acUp");
  await see("save_routine", { assetId: ac, title: "Spring service", yearly: true, nextDue: day(20), forWarranty: true });
  const next = async () => (await see("view_binder", { assetId: ac })).routines[0];
  const first = await next();
  assert.deepEqual([first.yearly, first.forWarranty, first.status], [true, true, "later"]);
  const done = (happenedOn: string) => see("log_work", { assetId: ac, scheduleId: first.id, note: "Spring service", happenedOn });
  await done(day(-300));
  assert.equal((await next()).nextDue, day(20));
  await done(day(-10));
  assert.equal((await next()).nextDue.slice(5), day(20).slice(5) === "02-29" ? "02-28" : day(20).slice(5));
  assert.equal(Number((await next()).nextDue.slice(0, 4)), Number(day(20).slice(0, 4)) + 1);
  await assert.rejects(see("save_routine", { assetId: ac, title: "x", nextDue: day(1) }), /how often/);
});

test("the home warranty keeps who to call and what it covers", async () => {
  const dish = home.asset("dish1"), fridge = home.asset("fridge");
  const plan = { title: "Whole Home Plan", company: "Example Home Warranty", phone: "555-0100", policyNumber: "P-1", claimFeeCents: 10000, covers: "Main appliances", expiresOn: day(40), assetIds: [dish, fridge] };
  const { id, said } = await see("save_home_plan", plan);
  assert.match(said, /covering 2 items/);
  assert.equal((await see("view_binder", { assetId: dish })).homePlan.phone, "555-0100");
  assert.equal(((await runAsAgent(db, "assets", "ann", "get_asset", { assetId: dish })) as any).homeWarranty.company, "Example Home Warranty");
  // It comes up with the other renewals before it ends.
  assert.ok(((await runAsAgent(db, "chief", "ann", "get_today", {})) as any).renewals.some((r: any) => r.title === "Whole Home Plan"));
  await see("save_home_plan", { ...plan, planId: id, assetIds: [fridge] });
  assert.equal((await see("view_binder", { assetId: dish })).homePlan, null);
  await assert.rejects(see("save_home_plan", { ...plan, assetIds: ["other-boiler"] }), /no longer in the records/);
  await assert.rejects(see("save_home_plan", { ...plan, planId: id, assetIds: [] }, "ben"), /No plan/);
  await see("remove_home_plan", { planId: id });
  assert.deepEqual((await see("view_binders")).homePlans, []);
  assert.equal((await see("view_binder", { assetId: fridge })).homePlan, null);
});

test("a template asks for baseline details, takes others, and never blocks", async () => {
  const add = { type: "system", template: "water_heater", name: "Cottage water heater" };
  const { id } = await see("save_record", { ...add, make: "Rheem", specs: { Kind: "Tank", "Color of the tank": "Gray" } });
  const got = await see("view_binder", { assetId: id });
  assert.equal(got.template.key, "water_heater");
  assert.deepEqual(got.record.specs, { Kind: "Tank", "Color of the tank": "Gray" });
  assert.deepEqual(got.record.missing, ["Model", "Serial number", "Installed on", "Usual company", "Power", "Capacity", "Shutoff location"]);
  await assert.rejects(see("save_record", { ...add, template: "vehicle" }), /different category/);
  // One from before templates uses the plain one, and saving without details leaves them alone.
  assert.equal((await see("view_binder", { assetId: home.asset("acUp") })).template.key, "system");
  await see("save_record", { ...add, assetId: id });
  assert.equal((await see("view_binder", { assetId: id })).record.specs.Kind, "Tank");
  for (const type of s.ASSET_TYPE) assert.ok(TEMPLATES.some((t) => t.key === type), type);
});

test("a category shows its items' history and warranties together, for this home only", async () => {
  await see("log_work", { assetId: home.asset("dish1"), note: "New pump", happenedOn: home.today, costCents: 20000, warranty: { title: "Pump", expiresOn: day(-1) } });
  const all = await see("view_category", { type: "appliance" });
  assert.deepEqual([all.log[0].item, all.log[0].note], ["Kitchen dishwasher", "New pump"]);
  assert.ok(all.spentThisYearCents >= 20000 && all.spentCents >= all.spentThisYearCents);
  assert.equal(all.papers.find((p: any) => p.title === "Pump").ended, true);
  assert.ok(all.papers.some((p: any) => p.title === "Wine cooler warranty"));
  assert.ok(!all.papers.some((p: any) => p.item.includes("boiler")));
  const few = await see("view_category", { type: "appliance", entries: 1 });
  assert.deepEqual([few.log.length, few.total], [1, all.total]);
  await see("add_mileage", { assetId: car, mileage: 38300, happenedOn: home.today });
  const cars = await see("view_category", { type: "vehicle" });
  assert.equal(cars.last.find((l: any) => l.assetId === car).note, "Oil change");
  assert.ok(!(await see("view_category", { type: "vehicle" }, "ben")).log.some((e: any) => e.item.startsWith("Volvo")));
  assert.equal((await see("view_category", { type: "area" })).total, 0);
});

test("a roof can move to House & Yard, a vehicle can't move, and lapsed cover and urgent jobs are flagged", async () => {
  const { id } = await see("save_record", { type: "other", name: "Shed roof", make: "Slate" });
  await see("move_record", { assetId: id, type: "area", template: "roof" });
  const moved = await see("view_binder", { assetId: id });
  assert.deepEqual([moved.record.type, moved.template.key, moved.record.make], ["area", "roof", "Slate"]);
  await assert.rejects(see("move_record", { assetId: car, type: "other" }), /vehicle/);
  await assert.rejects(see("move_record", { assetId: id, type: "vehicle" }));
  await assert.rejects(see("move_record", { assetId: id, type: "other", template: "roof" }), /different category/);
  const { home: name, records } = await see("view_binders");
  assert.ok(name);
  assert.ok(records.some((r: any) => r.flag === "expired") && records.some((r: any) => r.flag === "urgent"));
});

test("a boat or mower counts engine hours, and its care comes due by them", async () => {
  const { id } = await see("save_record", { type: "vehicle", template: "boat", name: "Tender", specs: { "Hull ID": "BWCE4829K122" }, mileage: 80, routines: [{ title: "Engine service", days: 365, everyMiles: 100, nextDue: day(300), nextDueMiles: 100 }] });
  let got = await see("view_binder", { assetId: id });
  assert.deepEqual([got.record.meter, got.record.mileage, got.routines[0].unit, got.routines[0].status], ["hours", 80, "hours", "later"]);
  assert.match((await see("add_mileage", { assetId: id, mileage: 95, happenedOn: home.today })).said, /95 engine hours/);
  assert.equal((await see("view_binder", { assetId: id })).routines[0].status, "soon");
  assert.ok((await see("view_binder", { assetId: id })).log.every((e: { note: string }) => e.note === "Engine hours reading"));
  await assert.rejects(see("add_mileage", { assetId: id, mileage: 400, happenedOn: home.today }), /engine hours/);
  await assert.rejects(see("save_record", { assetId: id, type: "vehicle", template: "vehicle", name: "Tender" }), /can't switch/);
  // A mower keeps its serial number, though it is filed with the vehicles.
  const mower = await see("save_record", { type: "vehicle", template: "equipment", name: "Spare mower", serialNumber: "TDR-1" });
  assert.equal((await see("view_binder", { assetId: mower.id })).record.serialNumber, "TDR-1");
  assert.equal((await see("view_binder", { assetId: car })).record.meter, "miles");
});

test("an item can be removed, taking its routines and papers but not its history", async () => {
  await oil();
  await see("log_work", { assetId: car, note: "New wipers", happenedOn: day(-3) });
  await oil({ title: "Wash", nextDue: day(1), everyMiles: undefined, nextDueMiles: undefined });
  await openDueTickets(db);
  await assert.rejects(see("remove_item", { assetId: car }, "ben"), /./);
  const booked = await db.select().from(s.tickets).where(eq(s.tickets.assetId, car));
  await db.update(s.tickets).set({ visitStart: new Date(Date.now() + 86_400_000).toISOString(), visitEnd: new Date(Date.now() + 90_000_000).toISOString(), status: "scheduled" }).where(eq(s.tickets.id, booked[0]!.id));
  await assert.rejects(see("remove_item", { assetId: car }), /Cancel the visit first/);
  await db.update(s.tickets).set({ visitStart: null, visitEnd: null, status: "open" }).where(eq(s.tickets.id, booked[0]!.id));
  const entries = await db.$count(s.timeline, eq(s.timeline.assetId, car));
  assert.match((await see("remove_item", { assetId: car })).said, /^Removed: /);
  assert.ok(!(await see("view_binders")).records.some((v: any) => v.id === car));
  await assert.rejects(binder(), /No record/);
  for (const table of [s.schedules, s.renewals]) assert.equal(await db.$count(table, and(eq(table.assetId, car), isNull(table.archivedAt))), 0);
  assert.equal(await db.$count(s.tickets, and(eq(s.tickets.assetId, car), eq(s.tickets.status, "open"), isNotNull(s.tickets.scheduleId))), 0);
  assert.equal(await db.$count(s.timeline, eq(s.timeline.assetId, car)), entries);
  const today = await see("view_today");
  assert.ok(!JSON.stringify(today.care ?? []).includes(car) && !JSON.stringify(today.ending).includes(car));
  assert.equal(await openDueTickets(db), 0);
});
