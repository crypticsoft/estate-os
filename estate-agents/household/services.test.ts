import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { openDb, type Db } from "./db.ts";
import { openTestHome } from "./homes.ts";
import { after } from "./services.ts";
import { runAsAgent, runAsPerson } from "./store.ts";

let db: Db, vendorId: string;
const see = (name: string, input: unknown = {}) => runAsPerson(db, "ann", name, input) as Promise<any>;

beforeEach(async () => {
  db = await openDb();
  await openTestHome(db, "ann", { slug: "blank", name: "Blank", timeZone: "America/Phoenix" });
  vendorId = (await see("save_vendor", { name: "Green Crew", trade: "Yard" })).id;
});

test("a date moves on by one interval, and month ends don't spill over", () => {
  assert.deepEqual([after("2027-01-01", 3, "month"), after("2027-01-31", 1, "month"), after("2028-02-29", 1, "year"), after("2027-12-30", 1, "week")], ["2027-04-01", "2027-02-28", "2029-02-28", "2028-01-06"]);
});

test("a late service marked done moves from its own date, once", async () => {
  const { id } = await see("save_service", { vendorId, description: "Gutter cleaning", every: 3, unit: "month", feeCents: 4500, nextDue: "2026-01-01" });
  assert.equal((await see("view_today")).services.length, 1);
  await see("mark_service_done", { serviceId: id, dueOn: "2026-01-01" });
  await assert.rejects(see("mark_service_done", { serviceId: id, dueOn: "2026-01-01" }), /already marked/);
  const [vendor] = (await see("view_binders")).vendors;
  assert.equal(vendor.services[0].nextDue, "2026-04-01");
  const found = (await runAsAgent(db, "chief", "ann", "search_records", { text: "gutter" })) as any;
  assert.match(found.vendors[0].regular[0], /every 3 months, \$45\.00, next 2026-04-01/);
  await see("remove_service", { serviceId: id });
  assert.equal((await see("view_today")).services.length, 0);
});
