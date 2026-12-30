// The words for each setup question, and how a group's progress reads.
import type { SetupGroup, SetupView } from "./household";

export const QUESTION_TEXT: Record<string, { ask: string; one: string }> = {
  trades: { ask: "Who do you call for plumbing, electrical and AC?", one: "company" },
  outdoors: { ask: "Who does pest, termite, yard or pool work?", one: "company" },
  others: { ask: "Anyone else, such as an association or a handyman?", one: "company" },
  hvac: { ask: "Air conditioning and heating: how many, how old, when last serviced?", one: "unit" },
  water_heater: { ask: "Water heater: how old, and when was it last flushed?", one: "heater" },
  panel_water: { ask: "Electrical panel and water treatment", one: "item" },
  roof: { ask: "Roof: what it is made of, and how old", one: "roof" },
  vehicles: { ask: "What do you drive or keep running?", one: "vehicle" },
  oil: { ask: "When was the oil last changed?", one: "vehicle" },
  registration: { ask: "When does the registration run out?", one: "date" },
  appliances: { ask: "Which appliances do you have, and about how old are they?", one: "appliance" },
  repairs: { ask: "Any repair worth remembering?", one: "repair" },
  warranty: { ask: "Is there a home warranty?", one: "plan" },
  covered: { ask: "Which items does it cover?", one: "item" },
  regular: { ask: "Does a company do or charge for anything on a regular basis?", one: "service" },
  trees: { ask: "Trees and flower beds: what, who looks after them, when last trimmed?", one: "item" },
  pest_plans: { ask: "Pest and termite plans: how do they renew?", one: "plan" },
  waiting: { ask: "Is anything overdue or waiting to be done?", one: "job" },
};

const several = (n: number, one: string) => `${n} ${n === 1 ? one : one.endsWith("y") ? `${one.slice(0, -1)}ies` : `${one}s`}`;
const SHORT: Record<string, string> = { registration: "registration", oil: "oil change", repairs: "repairs", covered: "what is covered" };

/** A group's mark, one-line summary and button. */
export function groupProgress({ key, questions }: SetupGroup) {
  const open = questions.filter((q) => q.state === "open" || q.state === "skipped");
  const main = questions.find((q) => q.count);
  const unit = key === "people" ? "company" : key === "systems" ? "item" : main ? QUESTION_TEXT[main.key]!.one : "";
  // Companies and big systems are counted across their questions. Elsewhere the first answer says it best.
  const count = key === "people" || key === "systems" ? questions.reduce((sum, q) => sum + q.count, 0) : (main?.count ?? 0);
  const toCheck = open.map((q) => SHORT[q.key]).find(Boolean);
  const summary = [count ? `${several(count, unit)}${key === "vehicles" || key === "systems" ? " added" : ""}` : "", count && open.length ? (toCheck ? `${toCheck} to check` : `${open.length} left`) : "", !count && !open.length ? "Nothing to add" : ""].filter(Boolean).join(" · ");
  const state = !open.length ? ("done" as const) : open.length < questions.length || count ? ("part" as const) : ("new" as const);
  return { summary, state, button: state === "done" ? "Open" : state === "part" ? "Continue" : "Start" };
}

export const answeredText = (v: Pick<SetupView, "done" | "total">) => `${v.done} of ${v.total} answered`;
