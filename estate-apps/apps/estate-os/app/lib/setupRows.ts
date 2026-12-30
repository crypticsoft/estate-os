// What each group form sends to the household records. Only what was filled in is sent.
import type { Vendor } from "./household";

const clean = (v: string) => v.trim();

/** "About 5 years old" is saved as about that year, never as a day. */
export const aboutYear = (years: string, today: string) => (clean(years) ? `~${Number(today.slice(0, 4)) - Number(years)}` : undefined);

/** A company that does two things is saved once, with both. Everything it already had is kept. */
export function vendorInput(row: { trade: string; company: string; phone: string }, vendors: Vendor[]) {
  const name = clean(row.company), trade = clean(row.trade) || "Other", phone = clean(row.phone);
  const had = vendors.find((v) => v.name.toLowerCase() === name.toLowerCase());
  if (!had) return { name, trade: trade.slice(0, 60), ...(phone && { phone }) };
  const { id, contact, email, notes } = had;
  const both = had.trade.toLowerCase().includes(trade.toLowerCase()) ? had.trade : `${had.trade}, ${trade}`;
  return { vendorId: id, name: had.name, trade: both.slice(0, 60), ...(contact && { contact }), ...((had.phone || phone) && { phone: had.phone || phone }), ...(email && { email }), ...(notes && { notes }) };
}

/** Registration comes round every so many years, on the same date. */
export function registrationRoutine(expires: string, years: string) {
  const n = Math.min(10, Math.max(1, Number(years) || 1));
  return { title: "Registration", ...(n === 1 ? { yearly: true } : { days: 365 * n }), nextDue: expires };
}

export const oilRoutine = (lastDone: string) => ({ title: "Oil change", days: 183, lastDone });

export type NewVehicle = { year: string; make: string; model: string; miles: string; oil: string; expires: string; every: string };

export function vehicleInput(row: NewVehicle) {
  const [year, make, model, miles] = [clean(row.year), clean(row.make), clean(row.model), row.miles.replace(/[,\s]/g, "")];
  return {
    type: "vehicle" as const,
    template: "vehicle",
    name: [year, make, model].filter(Boolean).join(" "),
    ...(year && { year: Number(year) }),
    ...(make && { make }),
    ...(model && { model }),
    ...(miles && { mileage: Number(miles) }),
    routines: [...(row.oil ? [oilRoutine(row.oil)] : []), ...(row.expires ? [registrationRoutine(row.expires, row.every)] : [])],
  };
}

export type SystemRow = { template: "hvac" | "water_heater" | "system" | "roof"; name: string; years: string; last: string; material: string };

const CARE = { hvac: "Yearly service", water_heater: "Flush the tank", system: "Yearly service", roof: "Roof inspection" } as const;

export function systemInput({ template, name, years, last, material }: SystemRow, today: string) {
  const built = aboutYear(years, today);
  return {
    type: template === "roof" ? ("area" as const) : ("system" as const),
    template,
    name: clean(name),
    ...(built && { installedOn: built }),
    ...(clean(material) && { specs: { "Roof material": clean(material) } }),
    // A reminder is only set up from a real last time. Nothing is made up.
    routines: last ? [{ title: CARE[template], days: 365, lastDone: last }] : [],
  };
}

export type YardRow = { template: "yard" | "pests" | "termites"; name: string; detail: string; vendorId: string; last: string };

export function yardInput({ template, name, detail, vendorId, last }: YardRow) {
  const label = template === "yard" ? "Trees, palms and shrubs" : "Service plan";
  return {
    type: "area" as const,
    template,
    name,
    ...(vendorId && { vendorId }),
    specs: clean(detail) ? { [label]: clean(detail) } : {},
    routines: last ? [{ title: template === "yard" ? "Trim trees and shrubs" : template === "pests" ? "Pest treatment" : "Termite inspection", days: template === "pests" ? 91 : 365, lastDone: last }] : [],
  };
}
