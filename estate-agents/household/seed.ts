import type { Db } from "./db.ts";
import * as s from "./schema.ts";
import { addHousehold } from "./store.ts";

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** A made-up household with one manager. */
export async function seed(db: Db, { key, userId, name }: { key: string; userId: string; name: string }) {
  const ids = { householdId: `${key}-home`, vendorId: `${key}-vendor-hvac`, boilerId: `${key}-boiler`, carId: `${key}-car`, ticketId: `${key}-ticket-gutters`, scheduleId: `${key}-schedule-boiler` };
  const exists = await addHousehold(db, { id: ids.householdId, name, timeZone: "America/New_York", intakeAddress: `${key}@intake.test` });
  if (!exists) return ids;
  const by = { householdId: ids.householdId, createdBy: "seed" };
  await db.insert(s.members).values({ ...by, userId, role: "manager" });
  await db.insert(s.vendors).values([
    { ...by, id: ids.vendorId, name: "Northside Heating", trade: "HVAC", email: "service@northside.test" },
    { ...by, name: "Clearwater Pools", trade: "Pool service", email: "hello@clearwater.test" },
  ]);
  await db.insert(s.assets).values([
    { ...by, id: ids.boilerId, name: "Main house boiler", type: "system", zone: "Basement", make: "Viessmann", model: "Vitodens 200", installedOn: "2021-10-04", vendorId: ids.vendorId, specs: { filter: "16x25x4" } },
    { ...by, id: ids.carId, name: "Family SUV", type: "vehicle", zone: "Garage", make: "Volvo", model: "XC90" },
    { ...by, name: "Pool pump", type: "system", zone: "Pool house", make: "Pentair" },
  ]);
  await db.insert(s.timeline).values([
    { ...by, type: "service", happenedOn: inDays(-340), note: "Annual boiler service. Replaced filter.", assetId: ids.boilerId, vendorId: ids.vendorId, costCents: 38500 },
    { ...by, type: "service", happenedOn: inDays(-90), note: "Oil change and tire rotation", assetId: ids.carId, costCents: 21000, mileage: 41200 },
  ]);
  await db.insert(s.renewals).values([
    { ...by, type: "registration", title: "SUV registration", assetId: ids.carId, expiresOn: inDays(24) },
    { ...by, type: "warranty", title: "Boiler parts warranty", assetId: ids.boilerId, expiresOn: inDays(280) },
  ]);
  await db.insert(s.schedules).values({ ...by, id: ids.scheduleId, title: "Annual boiler service", assetId: ids.boilerId, rule: "yearly", nextDue: inDays(10) });
  await db.insert(s.tickets).values({ ...by, id: ids.ticketId, title: "Clean the gutters", status: "open", source: "person", dueOn: inDays(-3) });
  await db.insert(s.labels).values([{ ...by, name: "Winterize" }, { ...by, name: "Guest house" }]);
  return ids;
}
