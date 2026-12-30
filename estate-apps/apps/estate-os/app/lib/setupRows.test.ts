import { expect, test } from "vitest";

import { systemInput, vehicleInput, vendorInput, yardInput } from "./setupRows";

const vendor = { id: "v", name: "Desert Air", trade: "AC and heating", contact: "Sam", phone: "555-0100", email: null, notes: null, services: [] };

test("a company that does two things is saved once and keeps what it had", () => {
  expect(vendorInput({ trade: "Plumbing", company: " desert air ", phone: "" }, [vendor])).toEqual({ vendorId: "v", name: "Desert Air", trade: "AC and heating, Plumbing", contact: "Sam", phone: "555-0100" });
  expect(vendorInput({ trade: "Plumbing", company: "Pipe Co", phone: " " }, [vendor])).toEqual({ name: "Pipe Co", trade: "Plumbing" });
});

test("a vehicle gets reminders only for what was said", () => {
  const blank = { year: "2016", make: "Toyota", model: "Corolla", miles: "90,000", oil: "", expires: "", every: "1" };
  expect(vehicleInput(blank)).toMatchObject({ name: "2016 Toyota Corolla", mileage: 90000, routines: [] });
  expect(vehicleInput({ ...blank, oil: "2026-11", expires: "2027-09", every: "2" }).routines).toEqual([{ title: "Oil change", days: 183, lastDone: "2026-11" }, { title: "Registration", days: 730, nextDue: "2027-09" }]);
});

test("ages become about a year, and no last date means no reminder", () => {
  expect(systemInput({ template: "roof", name: "Roof", years: "12", last: "", material: "Tile" }, "2026-12-28")).toEqual({ type: "area", template: "roof", name: "Roof", installedOn: "~2014", specs: { "Roof material": "Tile" }, routines: [] });
  expect(yardInput({ template: "pests", name: "Pest control", detail: "Monthly, renews itself", vendorId: "", last: "" })).toMatchObject({ specs: { "Service plan": "Monthly, renews itself" }, routines: [] });
});
