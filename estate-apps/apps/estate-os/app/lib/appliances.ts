// What the grouped appliance form sends to the household records.
import type { BookSummary, HomePlan } from "./household";
import { said } from "./when";

export const USUAL_APPLIANCES = ["Refrigerator", "Dishwasher", "Washer", "Dryer", "Range or oven", "Microwave", "Garage refrigerator or freezer"];

/** So that a second visit to the form doesn't add the same appliance twice. */
export const inBinder = (name: string, records: Pick<BookSummary, "name" | "type">[]) => records.some((r) => r.type === "appliance" && r.name.trim().toLowerCase() === name.trim().toLowerCase());

/** An age is remembered roughly, so it is saved as "about" a year, never as a day. */
export function applianceInput(row: { name: string; make: string; years: string; note?: string | undefined }, today: string) {
  const years = row.years.trim(), make = row.make.trim(), note = row.note?.trim();
  return {
    type: "appliance" as const,
    template: "appliance",
    name: row.name.trim(),
    ...(make && { make }),
    // A repair or a remark, kept as said. It has no date, so none is made up.
    specs: note ? { Note: note } : {},
    ...(years && { installedOn: `~${Number(today.slice(0, 4)) - Number(years)}` }),
  };
}

/** A home warranty is saved whole: everything it already had, plus the new items. */
export function coverInput(plan: HomePlan, records: Pick<BookSummary, "id" | "homePlanId">[], added: string[]) {
  const { id, ended: _, covers, expiresOn, expiresOnPrecision, ...rest } = plan;
  return {
    ...rest,
    planId: id,
    ...(covers && { covers }),
    ...(expiresOn && { expiresOn: said(expiresOn, expiresOnPrecision) }),
    assetIds: [...new Set([...records.filter((r) => r.homePlanId === id).map((r) => r.id), ...added])],
  };
}
