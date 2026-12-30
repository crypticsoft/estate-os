import { expect, test } from "vitest";

import { due, ends, every, miles, fromDays, toCents, toDays, toNumber, nextSeason, waterFacts, groupOf, grouped, misfiled, searchBinder } from "./binder";

test("intervals read naturally and turn back into the same days", () => {
  expect(every({ days: 365, everyMiles: 5000 })).toBe("Every 12 months or 5,000 miles");
  expect(every({ days: 14, everyMiles: null })).toBe("Every 2 weeks");
  expect(every({ days: 7, everyMiles: null })).toBe("Every week");
  for (let days = 1; days <= 3650; days++) {
    const { n, unit } = fromDays(days);
    expect(toDays(n, unit)).toBe(days);
  }
});

test("amounts are read as typed, and anything else is not a number", () => {
  expect([toCents("$1,250.50"), toCents("95"), toCents(" "), toNumber("41,200"), toNumber("")]).toEqual([125050, 9500, undefined, 41200, undefined]);
  expect(toCents("1.234")).toBeNaN();
  expect(toCents("about 90")).toBeNaN();
});

test("a warranty says how it ends", () => {
  expect(ends({ expiresOn: null, expiresMiles: null })).toBe("lifetime");
  expect(ends({ expiresOn: null, expiresMiles: 60000 })).toBe("at 60,000 miles");
});

test("seasonal care starts at its next time of year", () => {
  expect(nextSeason("04-15", "2026-12-27")).toBe("2027-04-15");
  expect(nextSeason("04-15", "2027-04-15")).toBe("2027-04-15");
});

test("water readings say when they are high", () => {
  expect(waterFacts({ pressurePsi: 85, tdsPpm: 180 })).toEqual(["85 psi (high)", "180 ppm dissolved solids"]);
  expect(waterFacts({ pressurePsi: null, tdsPpm: null })).toEqual([]);
});

test("items sit under the right heading in each tab", () => {
  const item = (type: "system" | "vehicle" | "other", name: string, template: string = type) => ({ type, name, template, make: null, model: null });
  expect(["Main house boiler", "Water softener", "Pool heater", "Sump pump", "Front gate motor"].map((n) => groupOf(item("system", n)))).toEqual(["Heating & cooling", "Water & plumbing", "Pool & spa", "Safety & power", "Everything else"]);
  expect(groupOf(item("system", "Guest house water heater", "water_heater"))).toBe("Water & plumbing");
  expect(grouped("vehicle", [item("vehicle", "Boston Whaler boat"), item("vehicle", "Volvo XC90")]).map(([name]) => name)).toEqual(["Road vehicles", "Marine & equipment"]);
  expect(misfiled([item("other", "Barn roof"), item("other", "Dock")]).map((r) => r.name)).toEqual(["Barn roof"]);
});

test("search finds categories and items by name", () => {
  const records = [{ type: "system" as const, name: "Main house boiler", template: "system", make: "Viessmann", model: null }, { type: "area" as const, name: "Termite protection", template: "termites", make: null, model: null }];
  const templates = [{ key: "termites", name: "Termites", type: "area" as const }];
  expect(searchBinder("boil", records, templates).items.map((r) => r.name)).toEqual(["Main house boiler"]);
  expect(searchBinder("house and yard", records, templates).categories.map(([type]) => type)).toEqual(["area"]);
  expect(searchBinder("termit", records, templates).categories.map(([type]) => type)).toEqual(["area"]);
  expect(searchBinder("heating", records, templates).items.map((r) => r.name)).toEqual(["Main house boiler"]);
  expect(searchBinder("  ", records, templates)).toEqual({ categories: [], items: [] });
});

test("boats and mowers are written in engine hours", () => {
  expect(miles(1, "hours")).toBe("1 engine hour");
  expect(every({ days: 365, everyMiles: 100, unit: "hours" })).toBe("Every 12 months or 100 engine hours");
  expect(due({ nextDue: "2027-04-01", nextDueMiles: 200, unit: "hours" })).toBe("Apr 1, 2027 or at 200 engine hours");
  expect(ends({ expiresOn: null, expiresMiles: 500 }, "hours")).toBe("at 500 engine hours");
});
