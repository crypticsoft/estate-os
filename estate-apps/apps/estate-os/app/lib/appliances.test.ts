import { expect, test } from "vitest";

import { applianceInput, coverInput, inBinder } from "./appliances";

test("an age is saved as about a year, and a blank one is left out", () => {
  expect(applianceInput({ name: " Dishwasher ", make: "Bosch", years: "3" }, "2026-12-28")).toEqual({ type: "appliance", template: "appliance", name: "Dishwasher", make: "Bosch", specs: {}, installedOn: "~2023" });
  expect(applianceInput({ name: "Dryer", make: " ", years: "" }, "2026-12-28")).toEqual({ type: "appliance", template: "appliance", name: "Dryer", specs: {} });
  expect(applianceInput({ name: "Washer", make: "", years: "1" }, "2027-01-01").installedOn).toBe("~2026");
});

test("an appliance already in the binder is found whatever its capitals", () => {
  expect(inBinder("Washer", [{ name: "washer ", type: "appliance" }])).toBe(true);
  expect(inBinder("Washer", [{ name: "Washer", type: "other" }])).toBe(false);
});

test("linking cover keeps the plan's details and the items it already had", () => {
  const plan = { id: "p1", title: "Cover Co", company: "Cover Co", phone: "555-0100", claimFeeCents: 12500, covers: null, expiresOn: "2027-09-01", expiresOnPrecision: "month" as const, ended: false };
  expect(coverInput(plan, [{ id: "a", homePlanId: "p1" }, { id: "b", homePlanId: null }], ["c"])).toEqual({ planId: "p1", title: "Cover Co", company: "Cover Co", phone: "555-0100", claimFeeCents: 12500, expiresOn: "2027-09", assetIds: ["a", "c"] });
});
