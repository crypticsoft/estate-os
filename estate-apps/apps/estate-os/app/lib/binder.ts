// How the binder writes intervals, miles and money.
import { date } from "@/lib/when";
import type { BookSummary, BookType, Meter, Paper, Routine, Template } from "@/lib/household";

export const TYPES: [BookType, string][] = [["vehicle", "Vehicles"], ["appliance", "Appliances"], ["system", "Systems"], ["area", "House & Yard"], ["other", "Other"]];

type Grouped = Pick<BookSummary, "type" | "name" | "template">;
/** The headings inside each tab, in order. A name that matches none goes under the last one. */
const GROUPS: Partial<Record<BookType, [string, RegExp?][]>> = {
  vehicle: [["Road vehicles"], ["Marine & equipment", /boat|whaler|skiff|yacht|jet ?ski|mower|tractor|gator|atv|utv|snow|golf cart|trailer/i]],
  appliance: [["Kitchen", /refrigerat|fridge|freezer|dishwasher|range|oven|stove|cooktop|microwave|wine|ice|coffee|hood|disposal/i], ["Laundry & utility", /wash|dry|laundry|iron|vacuum|dehumidif/i], ["Other appliances"]],
  system: [["Pool & spa", /pool|spa\b|hot tub|sauna/i], ["Water & plumbing", /water|plumb|septic|well\b|softener|booster|sewer|sprinkler|irrigation/i], ["Safety & power", /generator|alarm|fire|smoke|sump|switch|panel|battery|solar|camera|security|lock/i], ["Heating & cooling", /heat|boiler|furnace|air condition|hvac|cool|mini.?split|radiant|thermostat|humidif/i], ["Everything else"]],
  other: [["Structures", /roof|dock|barn|fence|deck|shed|garage|gazebo|wall|gate|pier|patio/i], ["Valuables", /piano|art\b|painting|sculpture|furniture|antique|clock|rug|instrument|watch|silver/i], ["Everything else"]],
};
const SYSTEM_ORDER = ["Heating & cooling", "Water & plumbing", "Pool & spa", "Safety & power", "Everything else"];

export function groupOf(v: Grouped) {
  // What it was added as settles it. Otherwise the name has to.
  if (v.type === "system" && v.template === "hvac") return "Heating & cooling";
  if (v.type === "system" && v.template === "water_heater") return /pool|spa|hot tub/i.test(v.name) ? "Pool & spa" : "Water & plumbing";
  const groups = GROUPS[v.type];
  if (!groups) return "";
  const fallback = groups.find(([, match]) => !match)![0];
  return groups.find(([, match]) => match?.test(v.name))?.[0] ?? fallback;
}

/** A tab's items under their headings, leaving out headings with nothing under them. */
export function grouped<T extends Grouped>(type: BookType, records: T[]): [string, T[]][] {
  const names = type === "system" ? SYSTEM_ORDER : (GROUPS[type]?.map(([name]) => name) ?? [""]);
  return names.map((name): [string, T[]] => [name, records.filter((r) => groupOf(r) === name)]).filter(([, list]) => list.length);
}

/** Roofs filed under Other, where the roof template can't reach them. */
export const misfiled = <T extends Grouped>(records: T[]) => records.filter((r) => r.type === "other" && /\broof\b|gutter/i.test(r.name));

/** Every word typed has to appear in a category's names, or in an item's name, make, model or category. */
export function searchBinder<T extends Grouped & { make: string | null; model: string | null }>(query: string, records: T[], templates: Pick<Template, "key" | "name" | "type">[]) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (...parts: (string | null | undefined)[]) => { const text = parts.filter(Boolean).join(" ").toLowerCase().replace(/&/g, "and"); return words.every((w) => text.includes(w === "&" ? "and" : w)); };
  if (!words.length) return { categories: [] as [BookType, string][], items: [] as T[] };
  return {
    categories: TYPES.filter(([type, label]) => has(label, ...templates.filter((t) => t.type === type && t.key !== type).map((t) => t.name), ...(GROUPS[type]?.map(([name]) => name) ?? []).filter((name) => name !== "Everything else"))),
    items: records.filter((r) => has(r.name, r.make, r.model, TYPES.find(([type]) => type === r.type)?.[1], groupOf(r))),
  };
}

/** The next time that day of the year comes around. */
export const nextSeason = (season: string, today: string) => `${Number(today.slice(0, 4)) + (season < today.slice(5) ? 1 : 0)}-${season}`;

/** How far or how long something has run: "24,810 miles", or "142 engine hours" for a boat or mower. */
export const miles = (n: number, unit: Meter = "miles") => `${n.toLocaleString("en-US")} ${unit === "miles" ? "miles" : n === 1 ? "engine hour" : "engine hours"}`;
export const money = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
export { date };

const IN_DAYS = { months: 365 / 12, weeks: 7, days: 1 };
export type Unit = keyof typeof IN_DAYS;
export const toDays = (n: number, unit: Unit) => Math.round(n * IN_DAYS[unit]);

/** 365 days is 12 months, 14 days is 2 weeks. Always turns back into the same number of days. */
export function fromDays(days: number): { n: number; unit: Unit } {
  for (const unit of ["months", "weeks"] as const) {
    const n = Math.round(days / IN_DAYS[unit]);
    if (n > 0 && toDays(n, unit) === days) return { n, unit };
  }
  return { n: days, unit: "days" };
}

export function every(r: { days?: number | null; everyMiles?: number | null; unit?: Meter }) {
  if (!r.days) return "Every year, same date";
  const { n, unit } = fromDays(r.days);
  return `Every ${n === 1 ? unit.slice(0, -1) : `${n} ${unit}`}${r.everyMiles ? ` or ${miles(r.everyMiles, r.unit)}` : ""}`;
}
export const due = (r: Pick<Routine, "nextDue" | "nextDuePrecision" | "nextDueMiles" | "unit">) => `${date(r.nextDue, r.nextDuePrecision)}${r.nextDueMiles ? ` or at ${miles(r.nextDueMiles, r.unit)}` : ""}`;
export function ends(p: Pick<Paper, "expiresOn" | "expiresOnPrecision" | "expiresMiles" | "unit">, unit = p.unit) {
  const end = [p.expiresOn && date(p.expiresOn, p.expiresOnPrecision), p.expiresMiles && `at ${miles(p.expiresMiles, unit)}`].filter(Boolean).join(" or ");
  return end || "lifetime";
}

/** "1,250.50" is 125050. Undefined for empty, NaN for anything that isn't an amount. */
export function toCents(typed: string) {
  const plain = typed.replace(/[$,\s]/g, "");
  if (!plain) return undefined;
  return /^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(plain) ? Math.round(Number(plain) * 100) : NaN;
}
export const toNumber = (typed: string) => (typed.trim() ? Number(typed.replace(/[,\s]/g, "")) : undefined);

/** Common limits, not this home's own: most plumbing codes ask for a pressure regulator above 80 psi, and
 *  the EPA's guideline for taste is 500 ppm of dissolved solids. */
export const HIGH = { pressurePsi: 80, tdsPpm: 500 };
export const waterFacts = (w: { pressurePsi: number | null; tdsPpm: number | null }) => [
  w.pressurePsi !== null && `${w.pressurePsi} psi${w.pressurePsi > HIGH.pressurePsi ? " (high)" : ""}`,
  w.tdsPpm !== null && `${w.tdsPpm} ppm dissolved solids${w.tdsPpm > HIGH.tdsPpm ? " (high)" : ""}`,
].filter((x): x is string => Boolean(x));
