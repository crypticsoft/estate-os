// A larger made-up estate with known answers, for testing. The same every time; dates move with today.
import { eq, sql } from "drizzle-orm";
import type { Db } from "./db.ts";
import * as s from "./schema.ts";
import { addHousehold } from "./store.ts";

const ZONE = "America/New_York";
export const plus = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date());

/** The moment it is `hour` o'clock at the estate on `day`. */
export function at(day: string, hour: number) {
  const guess = Date.parse(`${day}T00:00:00Z`) + hour * 3_600_000;
  const shown = Date.parse(`${new Date(guess).toLocaleString("en-US", { timeZone: ZONE })} UTC`);
  return new Date(2 * guess - shown).toISOString();
}

export function nextMonday(from = today()) {
  const weekday = new Date(`${from}T00:00:00Z`).getUTCDay();
  return plus(from, (8 - weekday) % 7 || 7);
}

const VENDORS: [key: string, name: string, trade: string][] = [
  ["heat", "Northside Heating", "HVAC"], ["plumb", "Northside Plumbing", "Plumbing"], ["pool", "Clearwater Pools", "Pool service"], ["lawn", "Greenfield Grounds", "Landscaping"],
  ["elec", "Bright Electric", "Electrician"], ["auto", "Harbor Motors", "Auto repair"], ["roof", "Summit Roofing", "Roofing"], ["pest", "Shoreline Pest", "Pest control"],
  ["lift", "Tri-County Elevator", "Elevator"], ["gen", "Backup Power Co", "Generators"], ["alarm", "Sentry Fire and Alarm", "Alarms"], ["appl", "Coastal Appliance", "Appliance repair"],
];

const ASSETS: [key: string, name: string, type: (typeof s.ASSET_TYPE)[number], zone: string, make: string, vendor?: string][] = [
  // Look-alikes, so finding "a boiler" isn't enough.
  ["boilerMain", "Main house boiler", "system", "Main house basement", "Viessmann", "heat"], ["boilerGuest", "Guest house boiler", "system", "Guest house", "Buderus", "heat"],
  ["pumpMain", "Main pool pump", "system", "Pool house", "Pentair", "pool"], ["pumpGuest", "Guest house pool pump", "system", "Guest house", "Hayward", "pool"],
  ["xc90", "Volvo XC90", "vehicle", "Garage", "Volvo", "auto"], ["xc60", "Volvo XC60", "vehicle", "Garage", "Volvo", "auto"], ["truck", "Ford F-150", "vehicle", "Barn", "Ford", "auto"], ["mower", "John Deere mower", "vehicle", "Barn", "John Deere", "lawn"],
  ["heaterMain", "Main house water heater", "system", "Main house basement", "Rheem", "plumb"], ["heaterGuest", "Guest house water heater", "system", "Guest house", "Rheem", "plumb"], ["heaterPool", "Pool house water heater", "system", "Pool house", "Bradford White", "plumb"],
  ["acUp", "Upstairs air conditioner", "system", "Main house second floor", "Carrier", "heat"], ["acDown", "Downstairs air conditioner", "system", "Main house first floor", "Carrier", "heat"], ["acGuest", "Guest house air conditioner", "system", "Guest house", "Lennox", "heat"],
  ["generator", "Backup generator", "system", "Utility yard", "Kohler", "gen"], ["well", "Well pump", "system", "Utility yard", "Grundfos", "plumb"], ["septic", "Septic system", "system", "Grounds", "Infiltrator", "plumb"], ["softener", "Water softener", "system", "Main house basement", "Culligan", "plumb"],
  ["elevator", "House elevator", "system", "Main house", "Savaria", "lift"], ["fire", "Fire alarm panel", "system", "Main house", "Honeywell", "alarm"], ["sprinklers", "Lawn sprinklers", "system", "Grounds", "Hunter", "lawn"], ["poolHeater", "Pool heater", "system", "Pool house", "Raypak", "pool"], ["hotTub", "Hot tub", "system", "Terrace", "Bullfrog", "pool"], ["sump", "Sump pump", "system", "Main house basement", "Zoeller", "plumb"],
  ["fridge", "Kitchen refrigerator", "appliance", "Main kitchen", "Sub-Zero", "appl"], ["wine", "Wine cooler", "appliance", "Pantry", "Sub-Zero", "appl"], ["range", "Kitchen range", "appliance", "Main kitchen", "Wolf", "appl"], ["dish1", "Kitchen dishwasher", "appliance", "Main kitchen", "Miele", "appl"], ["dish2", "Pantry dishwasher", "appliance", "Pantry", "Miele", "appl"], ["washer", "Laundry washer", "appliance", "Laundry room", "Miele", "appl"], ["dryer", "Laundry dryer", "appliance", "Laundry room", "Miele", "appl"], ["ice", "Ice maker", "appliance", "Pantry", "Scotsman", "appl"], ["guestFridge", "Guest house refrigerator", "appliance", "Guest house", "Bosch", "appl"],
  ["roofMain", "Main house roof", "other", "Main house", "Slate", "roof"], ["roofBarn", "Barn roof", "other", "Barn", "Metal", "roof"], ["dock", "Dock", "other", "Waterfront", "Cedar"], ["gate", "Front gate motor", "system", "Driveway", "LiftMaster", "elec"], ["piano", "Steinway piano", "other", "Music room", "Steinway"], ["chimney", "Library chimney", "other", "Library", "Masonry", "roof"], ["boat", "Boston Whaler boat", "vehicle", "Dock", "Boston Whaler", "auto"],
];

const SCHEDULES: [title: string, asset: string, rule: (typeof s.SCHEDULE_RULE)[number], days: number | null, dueIn: number, cents: number][] = [
  ["Annual main boiler service", "boilerMain", "yearly", null, 40, 41000], ["Annual guest boiler service", "boilerGuest", "yearly", null, 75, 32000], ["Generator load test", "generator", "every_n_days", 90, 5, 18000], ["Elevator inspection", "elevator", "yearly", null, 120, 60000],
  ["Fire alarm test", "fire", "yearly", null, 9, 27500], ["Pump the septic tank", "septic", "days_after_completion", 730, 210, 52000], ["Replace softener salt", "softener", "days_after_completion", 45, 20, 4000], ["Clean the chimney", "chimney", "yearly", null, 260, 24000],
  ["Rotate mower blades", "mower", "every_n_days", 120, 60, 6500], ["Pool heater check", "poolHeater", "yearly", null, 130, 19000], ["Clean refrigerator coils", "fridge", "every_n_days", 180, 33, 0], ["Test the sump pump", "sump", "every_n_days", 90, 16, 0],
  ["Descale the ice maker", "ice", "every_n_days", 180, 90, 9500], ["Tune the piano", "piano", "every_n_days", 180, 50, 22500], ["Inspect the dock", "dock", "yearly", null, 100, 15000], ["Hot tub water change", "hotTub", "every_n_days", 90, 28, 7500],
];

/** Overdue on purpose: [title, days late, asset, priority]. */
const OVERDUE: [string, number, string, (typeof s.PRIORITY)[number]][] = [
  ["Repair the guest house gutter", 12, "", "high"], ["Fix the dripping laundry tap", 9, "washer", "normal"], ["Replace the barn light", 6, "", "low"], ["Main boiler pressure is low", 4, "boilerMain", "urgent"], ["Repaint the dock ladder", 2, "dock", "low"], ["Reset the front gate motor", 1, "gate", "normal"],
];

/** [title, type, asset, days from today]. Includes expired ones and both sides of 30 and 60 days. */
const RENEWALS: [string, (typeof s.RENEWAL_TYPE)[number], string, number][] = [
  ["F-150 registration", "registration", "truck", -5], ["Dock permit", "permit", "dock", 12], ["XC60 registration", "registration", "xc60", 21], ["Umbrella insurance", "insurance", "", 30], ["Elevator certificate", "permit", "elevator", 31], ["Wine cooler warranty", "warranty", "wine", 60], ["Hot tub warranty", "warranty", "hotTub", 61],
  ["XC90 registration", "registration", "xc90", 143], ["Boat registration", "registration", "boat", 160], ["Generator service contract", "contract", "generator", 190], ["Main boiler warranty", "warranty", "boilerMain", 300], ["Guest boiler warranty", "warranty", "boilerGuest", 410], ["Flood insurance", "insurance", "", 220], ["Alarm monitoring contract", "contract", "fire", 95], ["Beach club membership", "membership", "", 170],
];

/** [asset, vendor, days ago, note, cents, mileage]. These are the facts the history questions are about. */
const SERVICE: [string, string, number, string, number, number?][] = [
  ["boilerMain", "heat", 325, "Annual service and new filter", 41000], ["boilerMain", "heat", 500, "Replaced the pressure valve", 28500], ["boilerMain", "plumb", 610, "Fixed a leaking return pipe", 19000],
  ["boilerGuest", "heat", 290, "Annual service", 32000], ["boilerGuest", "heat", 60, "Replaced the circulator", 54000],
  ["xc60", "auto", 45, "Oil change", 9500, 38200], ["xc60", "auto", 230, "Tire rotation", 6000, 33100], ["xc90", "auto", 20, "Front brake pads", 48000, 61500], ["xc90", "auto", 200, "Oil change", 9500, 55900],
  ["pumpMain", "pool", 150, "Replaced the shaft seal", 21000], ["pumpGuest", "pool", 15, "Cleaned the impeller", 12000],
];

const PLACES = ["library", "music room", "front hall", "mud room", "pool house", "barn", "east bedroom", "west bedroom", "sun porch", "wine cellar"];
const JOBS = ["Touch up paint in the", "Replace a light bulb in the", "Oil the door hinges in the", "Wash the windows in the", "Check the smoke detector in the"];

/** Adds the estate for `userId`. Returns the ids and the answers tests can check against. */
export async function simulate(db: Db, userId: string, key = "sim") {
  const now = today(), monday = nextMonday(now), day = (n: number) => plus(now, n);
  const id = (kind: string, name: string) => `${key}-${kind}-${name}`;
  const householdId = `${key}-home`;
  const facts = {
    householdId, monday, today: now, yesterday: day(-1),
    asset: (name: string) => id("asset", name), vendor: (name: string) => id("vendor", name),
    overdue: OVERDUE.map(([title]) => title),
    expiresBy: (days: number) => RENEWALS.filter(([, , , n]) => n <= days).map(([title]) => title),
    renewal: (title: string) => day(RENEWALS.find(([t]) => t === title)![3]),
    spentOn: (asset: string) => SERVICE.filter(([a]) => a === asset).reduce((sum, [, , , , cents]) => sum + cents, 0),
    lastService: (asset: string) => day(-Math.min(...SERVICE.filter(([a]) => a === asset).map(([, , ago]) => ago))),
    gutterTicket: id("ticket", "overdue-0"), boilerTicket: id("ticket", "overdue-3"),
    /** Monday is busy until noon and has a visit from noon to 1, so this is the first free hour. */
    firstOpen: at(monday, 13),
    visits: ["Service the elevator doors", "Inspect the barn roof"],
    counts: { assets: ASSETS.length, vendors: VENDORS.length, schedules: SCHEDULES.length, renewals: RENEWALS.length, openTickets: OVERDUE.length + 2 + PLACES.length * JOBS.length },
  };
  const added = await addHousehold(db, { id: householdId, name: "Harbor House (simulated)", timeZone: ZONE, intakeAddress: `${key}@intake.test` });
  if (!added) return facts;
  const by = { householdId, createdBy: "simulation" };
  const assetId = (name: string) => (name ? facts.asset(name) : null);

  await db.insert(s.members).values({ ...by, userId, role: "manager" });
  await db.insert(s.vendors).values(VENDORS.map(([k, name, trade]) => ({ ...by, id: facts.vendor(k), name, trade, email: `office@${k}.test` })));
  await db.insert(s.assets).values(ASSETS.map(([k, name, type, zone, make, vendor], i) => ({ ...by, id: facts.asset(k), name, type, zone, make, template: k === "boat" ? "boat" : k === "mower" ? "equipment" : null, installedOn: day(-400 - i * 97), vendorId: vendor ? facts.vendor(vendor) : null })));
  // Sold last year. It should never come up again.
  await db.insert(s.assets).values({ ...by, id: facts.asset("jeep"), name: "Jeep Wrangler", type: "vehicle", zone: "Garage", make: "Jeep", archivedAt: at(day(-200), 9) });
  await db.insert(s.schedules).values(SCHEDULES.map(([title, asset, rule, days, dueIn], i) => ({ ...by, id: id("schedule", String(i)), title, assetId: assetId(asset), rule, days, nextDue: day(dueIn) })));
  await db.insert(s.renewals).values(RENEWALS.map(([title, type, asset, n]) => ({ ...by, title, type, assetId: assetId(asset), expiresOn: day(n) })));
  await db.insert(s.timeline).values(SERVICE.map(([asset, vendor, ago, note, costCents, mileage]) => ({ ...by, type: "service" as const, happenedOn: day(-ago), note, assetId: assetId(asset), vendorId: facts.vendor(vendor), costCents, mileage })));

  await db.insert(s.tickets).values([
    ...OVERDUE.map(([title, late, asset, priority], i) => ({ ...by, id: id("ticket", `overdue-${i}`), title, status: "open" as const, priority, source: "person" as const, assetId: assetId(asset), dueOn: day(-late) })),
    { ...by, title: facts.visits[0]!, status: "scheduled", source: "person", assetId: assetId("elevator"), vendorId: facts.vendor("lift"), dueOn: plus(monday, 4), visitStart: at(monday, 12), visitEnd: at(monday, 13) },
    { ...by, title: facts.visits[1]!, status: "scheduled", source: "person", assetId: assetId("roofBarn"), vendorId: facts.vendor("roof"), dueOn: plus(monday, 6), visitStart: at(plus(monday, 3), 10), visitEnd: at(plus(monday, 3), 11) },
    // Everyday jobs, enough to go past the 50-ticket limit of one list. A third have no due date.
    ...PLACES.flatMap((place, p) => JOBS.map((job, j) => ({ ...by, title: `${job} ${place}`, status: "open" as const, priority: "low" as const, source: "person" as const, dueOn: (p + j) % 3 ? day(3 + p * 5 + j * 11) : null }))),
  ]);

  // Two years of finished maintenance.
  const past = SCHEDULES.filter(([, asset]) => !SERVICE.some(([a]) => a === asset)).flatMap(([title, asset, , days, , cents], i) => {
    const every = days ?? 365;
    return Array.from({ length: Math.floor(730 / every) }, (_, n) => ({ title, asset, cents, i, n, on: day(-(n + 1) * every + 7) }));
  });
  await db.insert(s.tickets).values(past.map((x) => ({ ...by, id: id("ticket", `past-${x.i}-${x.n}`), title: x.title, status: "done" as const, source: "schedule" as const, assetId: assetId(x.asset), dueOn: x.on })));
  await db.insert(s.timeline).values(past.map((x) => ({ ...by, type: "ticket_done" as const, happenedOn: x.on, note: `${x.title}: done`, assetId: assetId(x.asset), ticketId: id("ticket", `past-${x.i}-${x.n}`), costCents: x.cents })));

  await db.insert(s.busyTimes).values([
    { ...by, startsAt: at(monday, 8), endsAt: at(monday, 12) }, { ...by, startsAt: at(plus(monday, 1), 0), endsAt: at(plus(monday, 2), 0) }, { ...by, startsAt: at(plus(monday, 2), 9), endsAt: at(plus(monday, 2), 15) },
  ]);
  const labels = await db.insert(s.labels).values(["Winterize", "Guest house", "Insurance claim"].map((name) => ({ ...by, id: id("label", name), name }))).returning();
  await db.insert(s.labelLinks).values(["sprinklers", "poolHeater", "dock"].map((k) => ({ ...by, labelId: labels[0]!.id, recordType: "asset" as const, recordId: facts.asset(k) })));
  return facts;
}

/** Lets time pass by moving every date in one household back, since the records always use the real today. */
export async function letTimePass(db: Db, householdId: string, days: number) {
  await db.update(s.schedules).set({ nextDue: sql`${s.schedules.nextDue} - ${days}::int` }).where(eq(s.schedules.householdId, householdId));
  await db.update(s.tickets).set({ dueOn: sql`${s.tickets.dueOn} - ${days}::int` }).where(eq(s.tickets.householdId, householdId));
  await db.update(s.renewals).set({ expiresOn: sql`${s.renewals.expiresOn} - ${days}::int` }).where(eq(s.renewals.householdId, householdId));
  await db.update(s.timeline).set({ happenedOn: sql`${s.timeline.happenedOn} - ${days}::int` }).where(eq(s.timeline.householdId, householdId));
}
