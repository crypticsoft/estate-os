// Setting a home up: the questions worth asking, and which of them the records already answer.
// Nothing is kept about an answered question. Only "skip" and "don't have" are saved.
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db.ts";
import * as s from "./schema.ts";
import { base, live, type Who } from "./store.ts";
import { templateOf } from "./templates.ts";

type Records = Awaited<ReturnType<typeof read>>;
type Question = { key: string; group: string; answered: (r: Records) => number };

const TRADES = /plumb|electric|hvac|heat|cool|air ?cond|\ba\/?c\b/i;
const OUTDOORS = /pest|termite|yard|landscap|lawn|pool|\btree|arbor|garden/i;

async function read(db: Db, who: Who) {
  const assets = await db.select().from(s.assets).where(live(s.assets, who));
  return {
    assets: assets.map((a) => ({ ...a, template: templateOf(a).key })),
    vendors: await db.select().from(s.vendors).where(live(s.vendors, who)),
    log: await db.select({ assetId: s.timeline.assetId, note: s.timeline.note, type: s.timeline.type }).from(s.timeline).where(live(s.timeline, who)),
    routines: await db.select({ assetId: s.schedules.assetId, title: s.schedules.title }).from(s.schedules).where(live(s.schedules, who)),
    renewals: await db.select({ assetId: s.renewals.assetId, type: s.renewals.type, title: s.renewals.title }).from(s.renewals).where(live(s.renewals, who)),
    services: await db.$count(s.vendorServices, live(s.vendorServices, who)),
    // A routine's own ticket isn't something the manager said was waiting.
    jobs: await db.$count(s.tickets, sql`${live(s.tickets, who)} and ${s.tickets.scheduleId} is null`),
  };
}

const vendorsWho = (r: Records, fits: (trade: string) => boolean) => r.vendors.filter((v) => fits(v.trade)).length;
const assetsWho = (r: Records, fits: (a: Records["assets"][number]) => boolean) => r.assets.filter(fits).length;
const named = (template: string, name: RegExp) => (r: Records) => assetsWho(r, (a) => a.template === template || (a.type !== "vehicle" && name.test(a.name)));
const ofType = (r: Records, type: string) => new Set(r.assets.filter((a) => a.type === type).map((a) => a.id));
/** Care done or set up on any vehicle. */
const onVehicles = (r: Records, what: RegExp) => {
  const cars = ofType(r, "vehicle");
  return [...r.log, ...r.routines.map((x) => ({ assetId: x.assetId, note: x.title })), ...r.renewals.map((x) => ({ assetId: x.assetId, note: `${x.type} ${x.title}` }))]
    .filter((x) => cars.has(x.assetId!) && what.test(x.note)).length;
};

export const GROUPS = [
  { key: "people", name: "People you call" },
  { key: "systems", name: "Big systems" },
  { key: "vehicles", name: "Vehicles" },
  { key: "appliances", name: "Appliances" },
  { key: "cover", name: "Cover and bills" },
  { key: "yard", name: "Yard and pests" },
  { key: "waiting", name: "Anything waiting" },
] as const;

export const QUESTIONS: Question[] = [
  { key: "trades", group: "people", answered: (r) => vendorsWho(r, (t) => TRADES.test(t)) },
  { key: "outdoors", group: "people", answered: (r) => vendorsWho(r, (t) => OUTDOORS.test(t)) },
  { key: "others", group: "people", answered: (r) => vendorsWho(r, (t) => !TRADES.test(t) && !OUTDOORS.test(t)) },
  { key: "hvac", group: "systems", answered: named("hvac", /hvac|heating|cooling|furnace|air ?cond|\ba\/?c\b|heat pump|boiler/i) },
  { key: "water_heater", group: "systems", answered: named("water_heater", /water heater/i) },
  { key: "panel_water", group: "systems", answered: named("water", /panel|softener|filtration|water treatment|reverse osmosis|water system/i) },
  { key: "roof", group: "systems", answered: named("roof", /\broof\b/i) },
  { key: "vehicles", group: "vehicles", answered: (r) => ofType(r, "vehicle").size },
  { key: "oil", group: "vehicles", answered: (r) => onVehicles(r, /\boil\b|engine service/i) },
  { key: "registration", group: "vehicles", answered: (r) => onVehicles(r, /registration/i) },
  { key: "appliances", group: "appliances", answered: (r) => ofType(r, "appliance").size },
  { key: "repairs", group: "appliances", answered: (r) => r.log.filter((e) => e.type === "service" && ofType(r, "appliance").has(e.assetId!)).length },
  { key: "warranty", group: "cover", answered: (r) => r.renewals.filter((x) => x.type === "home_warranty").length },
  { key: "covered", group: "cover", answered: (r) => assetsWho(r, (a) => Boolean(a.homePlanId)) },
  { key: "regular", group: "cover", answered: (r) => r.services },
  { key: "trees", group: "yard", answered: named("yard", /\byard\b|\btrees?\b|flower|garden|lawn/i) },
  { key: "pest_plans", group: "yard", answered: (r) => assetsWho(r, (a) => a.template === "pests" || a.template === "termites" || /\bpest|termite/i.test(a.name)) },
  { key: "waiting", group: "waiting", answered: (r) => r.jobs },
];

/** "card" is the Today card, put away. "later" means setup was looked at and left for another time. */
export const answerSetup = z.strictObject({ question: z.enum([...QUESTIONS.map((q) => q.key), "card", "later"]), answer: z.enum(["skipped", "none"]).nullable() });

export async function saveAnswer(db: Db, who: Who, { question, answer }: z.output<typeof answerSetup>) {
  if (!answer) await db.delete(s.setupAnswers).where(sql`${s.setupAnswers.householdId} = ${who.householdId} and ${s.setupAnswers.question} = ${question}`);
  else await db.insert(s.setupAnswers).values({ ...base(who), question, answer }).onConflictDoUpdate({ target: [s.setupAnswers.householdId, s.setupAnswers.question], set: { answer, updatedAt: sql`now()` } });
  return { id: question, said: "Saved." };
}

export async function showSetup(db: Db, who: Who) {
  const records = await read(db, who);
  const saved = new Map((await db.select({ question: s.setupAnswers.question, answer: s.setupAnswers.answer }).from(s.setupAnswers).where(live(s.setupAnswers, who))).map((a) => [a.question, a.answer]));
  const questions = QUESTIONS.map((q) => {
    const count = q.answered(records);
    // What is in the records wins over an old "don't have".
    return { key: q.key, group: q.group, count, state: count ? ("answered" as const) : (saved.get(q.key) ?? ("open" as const)) };
  });
  const done = questions.filter((q) => q.state === "answered" || q.state === "none").length;
  return {
    home: who.home, canEdit: who.role === "manager", total: QUESTIONS.length, done,
    // Never looked at, with nothing in it: the app opens on setup.
    fresh: done === 0 && saved.size === 0,
    card: !saved.has("card") && questions.some((q) => q.state === "open" || q.state === "skipped"),
    groups: GROUPS.map((g) => ({ ...g, questions: questions.filter((q) => q.group === g.key).map(({ group: _, ...q }) => q) })),
  };
}
