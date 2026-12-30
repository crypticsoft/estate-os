// The binder: one record book for each vehicle, appliance, system and area of the home. It keeps the
// details, routine care, maintenance log and warranties, and the home warranty plan that covers them.
import { and, asc, desc, eq, inArray, isNotNull, isNull, notInArray, or, sql, lt } from "drizzle-orm";
import { z } from "zod";
import { dueDay, lastDay, pastDay, saidDate, showDay, snap, type Precision } from "./approx.ts";
import type { Db } from "./db.ts";
import * as s from "./schema.ts";
import { changeService, serviceActions, servicesOf } from "./services.ts";
import { answerSetup, saveAnswer } from "./setup.ts";
import { meterOf, missingDetails, TEMPLATES, templateOf, templatesFor, type Meter } from "./templates.ts";
import { addDays, base, checkLinks, live, localDay, nextYear, own, Refused, type Who } from "./store.ts";

/** How early a routine shows as "soon", and its ticket opens. */
const AHEAD = { miles: 500, hours: 10 };
const DAYS_AHEAD = 14;
const MOST_IN_A_DAY = { miles: 1500, hours: 24 };

const id = z.string().min(1);
const day = z.iso.date();
const words = (max: number) => z.string().trim().min(1).max(max);
const miles = z.int().min(0).max(2_000_000);
const warranty = {
  title: words(150), covers: words(500).optional(), vendorId: id.optional(),
  expiresOn: saidDate.optional(), expiresMiles: miles.optional(), lifetime: z.boolean().default(false),
};
/** An end left blank by mistake must never read as "covered for life". */
const hasEnd = (w: { expiresOn?: string | undefined; expiresMiles?: number | undefined; lifetime: boolean }) => w.lifetime !== Boolean(w.expiresOn || w.expiresMiles);
const endMessage = "Give the warranty an end date or mileage, or mark it as lifetime.";

const routine = {
  title: words(150), days: z.int().min(1).max(3650).optional(),
  /** Seasonal: always the same day of the year, however late or early it was last done. */
  yearly: z.boolean().default(false),
  everyMiles: z.int().min(1).max(500_000).optional(),
  /** Left out when `lastDone` is given, which works it out and writes it in the log. */
  nextDue: saidDate.optional(), lastDone: saidDate.optional(), nextDueMiles: miles.optional(), forWarranty: z.boolean().default(false),
};
type RoutineInput = { days?: number | undefined; yearly: boolean; everyMiles?: number | undefined; nextDueMiles?: number | undefined };
const oftenOk = (r: RoutineInput) => r.yearly !== Boolean(r.days) && !r.everyMiles === (r.nextDueMiles === undefined);
const dated = (r: { nextDue?: string | undefined; lastDone?: string | undefined }) => Boolean(r.nextDue || r.lastDone);
const datedMessage = "Say when it is next due, or when it was last done.";
const oftenMessage = "Say how often it is due. If it also goes by miles, give both the miles (or engine hours) between services and the reading it is next due.";

export const binderViews = { view_binders: z.strictObject({}), view_setup: z.strictObject({}), view_binder: z.strictObject({ assetId: id }), view_category: z.strictObject({ type: z.enum(s.ASSET_TYPE), entries: z.int().min(1).max(5000).default(50) }) } as const;

export const binderActions = {
  ...serviceActions,
  /** A company the home uses. Sent whole, so a detail left out is cleared. */
  save_vendor: z.strictObject({ vendorId: id.optional(), name: words(100), trade: words(60), contact: words(100).optional(), phone: words(40).optional(), email: z.email("That email address doesn't look right.").max(200).transform((e) => e.toLowerCase()).optional(), notes: words(1000).optional() }),
  save_record: z.strictObject({
    /** The type is set once. Changing it would hide what was saved for the old one. */
    assetId: id.optional(), type: z.enum(s.ASSET_TYPE), name: words(100), serialNumber: words(80).optional(), template: z.enum(TEMPLATES.map((t) => t.key)).optional(),
    /** Every other detail, by name. Sent whole, so one left out is cleared. */
    specs: z.record(words(60), words(500)).refine((d) => Object.keys(d).length <= 40, "That is more than 40 details.").optional(), year: z.int().min(1885).max(2100).optional(), make: words(60).optional(), model: words(60).optional(),
    vin: z.string().transform((v) => v.replace(/[\s-]/g, "").toUpperCase()).refine((v) => /^[A-HJ-NPR-Z0-9]{17}$/.test(v) || /^[A-Z0-9]{4,16}$/.test(v), "A VIN has 17 letters and numbers, and never the letters I, O or Q. Cars from before 1981 may have fewer.").optional(),
    plate: words(20).optional(), zone: words(60).optional(), installedOn: saidDate.optional(), vendorId: id.optional(),
    /** What the odometer says today, for a new vehicle. */
    mileage: miles.optional(),
    /** Routines to start a new record with. */
    routines: z.array(z.strictObject(routine).refine(oftenOk, oftenMessage).refine(dated, datedMessage)).max(10).default([]),
  }),
  add_mileage: z.strictObject({ assetId: id, mileage: miles, happenedOn: day }),
  log_work: z.strictObject({ assetId: id, happenedOn: saidDate, note: words(1000), costCents: z.int().min(0).max(100_000_000).optional(), mileage: miles.optional(), pressurePsi: z.int().min(0).max(300).optional(), tdsPpm: z.int().min(0).max(20_000).optional(), vendorId: id.optional(), scheduleId: id.optional(), warranty: z.strictObject(warranty).refine(hasEnd, endMessage).optional() }),
  save_warranty: z.strictObject({ assetId: id, entryId: id.optional(), ...warranty }).refine(hasEnd, endMessage),
  save_routine: z.strictObject({ assetId: id, scheduleId: id.optional(), ...routine }).refine(oftenOk, oftenMessage).refine(dated, datedMessage),
  /** The home's warranty plan: who to call, and what it covers. */
  save_home_plan: z.strictObject({ planId: id.optional(), title: words(150), company: words(100), person: words(100).optional(), phone: words(40).optional(), email: z.email("That email address doesn't look right.").optional(), policyNumber: words(60).optional(), claimFeeCents: z.int().min(0).max(10_000_000).optional(), covers: words(1000).optional(), expiresOn: saidDate.optional(), assetIds: z.array(id).max(500) }),
  remove_home_plan: z.strictObject({ planId: id }),
  /** Files it under another category. A vehicle stays one, so nothing saved for it is hidden. */
  move_record: z.strictObject({ assetId: id, type: z.enum(s.ASSET_TYPE).exclude(["vehicle"]), template: z.enum(TEMPLATES.map((t) => t.key)).optional() }),
  /** Takes a whole item off the books, with its routines and papers. Set aside, not erased. */
  remove_item: z.strictObject({ assetId: id }),
  /** Takes a mistaken line out of the binder. It is set aside in the records, not erased. */
  remove_from_binder: z.strictObject({ assetId: id, kind: z.enum(["entry", "warranty", "routine"]), id }),
  /** Passes over a setup question, or takes that back. */
  answer_setup: answerSetup,
  /** A job that is waiting, opened from a plain form. */
  open_ticket: z.strictObject({ title: words(150), notes: words(2000).optional() }),
} as const;
type Input<N extends keyof typeof binderActions> = z.output<(typeof binderActions)[N]>;

/** Finds the record, and refuses miles for anything that has no odometer. */
const recordOf = async (db: Db, who: Who, assetId: string, usesMiles = false) => {
  const asset = await own(db, s.assets, who, assetId, "record");
  if (usesMiles && asset.type !== "vehicle") throw new Refused(`${asset.name} isn't a vehicle, so it has no mileage.`);
  return asset;
};
const show = (n: number) => n.toLocaleString("en-US");

/** The highest reading in each vehicle's history. An odometer only goes up. */
export async function mileages(db: Db, assetIds: string[]) {
  if (!assetIds.length) return new Map<string, { mileage: number; on: string; onPrecision: Precision | null }>();
  const rows = await db.selectDistinctOn([s.timeline.assetId], { assetId: s.timeline.assetId, mileage: s.timeline.mileage, on: s.timeline.happenedOn, onPrecision: s.timeline.happenedOnPrecision }).from(s.timeline)
    .where(and(inArray(s.timeline.assetId, assetIds), isNull(s.timeline.archivedAt), isNotNull(s.timeline.mileage))).orderBy(s.timeline.assetId, desc(s.timeline.mileage), asc(s.timeline.happenedOn));
  return new Map(rows.map((r) => [r.assetId!, { mileage: r.mileage!, on: r.on, onPrecision: r.onPrecision }]));
}

/** What an amount of use is called: "1,200 miles", "1 engine hour". */
const used = (n: number, meter: Meter) => `${show(n)} ${meter === "miles" ? "miles" : n === 1 ? "engine hour" : "engine hours"}`;
/** The log line for a reading taken on its own. */
const readingNote = (meter: Meter) => (meter === "miles" ? "Mileage reading" : "Engine hours reading");
const metersOf = async (db: Db, assetIds: string[]) =>
  new Map((await db.select({ id: s.assets.id, type: s.assets.type, template: s.assets.template }).from(s.assets).where(inArray(s.assets.id, assetIds))).map((a) => [a.id, meterOf(a)]));

/** Catches a mistyped reading, which would make every routine look overdue. */
async function checkReading(db: Db, who: Who, assetId: string, happenedOn: string, mileage: number) {
  const meter = (await metersOf(db, [assetId])).get(assetId)!;
  const readings = await db.select({ on: s.timeline.happenedOn, mileage: s.timeline.mileage }).from(s.timeline).where(and(live(s.timeline, who), eq(s.timeline.assetId, assetId), isNotNull(s.timeline.mileage)));
  const wrong = readings.find((r) => (r.on < happenedOn && r.mileage! > mileage) || (r.on > happenedOn && r.mileage! < mileage) || (r.on === happenedOn && Math.abs(r.mileage! - mileage) > MOST_IN_A_DAY[meter]));
  if (wrong) throw new Refused(`${used(mileage, meter)} on ${showDay(happenedOn)} doesn't fit: the binder has ${used(wrong.mileage!, meter)} on ${showDay(wrong.on)}. Please check both.`, 409);
}

type Plan = typeof s.schedules.$inferSelect;
/** Moves a routine on after it was done. Work from before the last time never moves it back. */
export async function moveOn(db: Db, plan: Plan, nextDue: string, doneAtMiles?: number, precision: Precision | null = null) {
  const nextDueMiles = plan.everyMiles && doneAtMiles !== undefined ? Math.max(plan.nextDueMiles ?? 0, doneAtMiles + plan.everyMiles) : plan.nextDueMiles;
  const later = nextDue > plan.nextDue;
  const next = { nextDue: later ? nextDue : plan.nextDue, nextDuePrecision: later ? precision : plan.nextDuePrecision, nextDueMiles };
  if (next.nextDue === plan.nextDue && next.nextDueMiles === plan.nextDueMiles) return undefined;
  await db.update(s.schedules).set({ ...next, updatedAt: sql`now()` }).where(eq(s.schedules.id, plan.id));
  return next;
}

/** Work up to six months early counts for this year. An older receipt doesn't. */
function nextSeason(nextDue: string, doneOn: string) {
  if (doneOn < addDays(nextDue, -182)) return nextDue;
  do nextDue = nextYear(nextDue); while (nextDue <= doneOn);
  return nextDue;
}

/** One line in the log. If it was a routine, that starts over and its open ticket is done. */
export async function logWork(db: Db, who: Who, { scheduleId, ...said }: { assetId: string; happenedOn: string; note: string; costCents?: number | undefined; mileage?: number | undefined; pressurePsi?: number | undefined; tdsPpm?: number | undefined; vendorId?: string | undefined; scheduleId?: string | undefined }) {
  const { day: happenedOn, precision } = pastDay(said.happenedOn, localDay(who.timeZone));
  const entry = { ...said, happenedOn, happenedOnPrecision: precision };
  await own(db, s.assets, who, entry.assetId, "asset");
  if (entry.vendorId) await own(db, s.vendors, who, entry.vendorId, "vendor");
  if (entry.happenedOn > localDay(who.timeZone)) throw new Refused("That day hasn't happened yet. The log is for finished work.");
  if (entry.mileage !== undefined) await checkReading(db, who, entry.assetId, entry.happenedOn, entry.mileage);
  const plan = scheduleId ? await own(db, s.schedules, who, scheduleId, "routine") : undefined;
  if (plan && plan.assetId !== entry.assetId) throw new Refused("That routine belongs to something else.");
  const [row] = await db.insert(s.timeline).values({ ...base(who), ...entry, type: "service" }).returning({ id: s.timeline.id, happenedOn: s.timeline.happenedOn, happenedOnPrecision: s.timeline.happenedOnPrecision, note: s.timeline.note });
  if (!plan) return row!;
  const doneAt = entry.mileage ?? (plan.everyMiles && entry.happenedOn === localDay(who.timeZone) ? (await mileages(db, [entry.assetId])).get(entry.assetId)?.mileage : undefined);
  // A yearly date keeps how exact it was. A counted one is only as exact as the day it was done.
  const exact = plan.rule === "yearly" ? plan.nextDuePrecision : precision;
  const next = await moveOn(db, plan, plan.rule === "yearly" ? nextSeason(plan.nextDue, entry.happenedOn) : snap(addDays(entry.happenedOn, plan.days!), precision), doneAt, exact);
  const done = { ...row!, routine: plan.title };
  if (!next) return { ...done, nextDue: plan.nextDue, nextDuePrecision: plan.nextDuePrecision, ...(plan.nextDueMiles !== null && { nextDueMiles: plan.nextDueMiles }) };
  const [ticket] = await db.update(s.tickets).set({ status: "done", updatedAt: sql`now()` }).where(and(live(s.tickets, who), eq(s.tickets.scheduleId, plan.id), notInArray(s.tickets.status, ["done", "skipped"]))).returning({ id: s.tickets.id });
  if (ticket) await db.update(s.timeline).set({ ticketId: ticket.id }).where(eq(s.timeline.id, row!.id));
  return { ...done, nextDue: next.nextDue, nextDuePrecision: next.nextDuePrecision, ...(next.nextDueMiles !== null && { nextDueMiles: next.nextDueMiles }) };
}

const dueText = (r: { nextDue: string; nextDuePrecision?: Precision | null; nextDueMiles?: number | null }, meter: Meter) => `${showDay(r.nextDue, r.nextDuePrecision)}${r.nextDueMiles ? ` or at ${used(r.nextDueMiles, meter)}, whichever comes first` : ""}`;

/** Routines, most pressing first. Agents see these too. */
export async function routinesOf(db: Db, who: Who, assetIds: string[]) {
  if (!assetIds.length) return [];
  const today = localDay(who.timeZone), readings = await mileages(db, assetIds), meters = await metersOf(db, assetIds);
  const rows = await db.select().from(s.schedules).where(and(live(s.schedules, who), inArray(s.schedules.assetId, assetIds))).orderBy(asc(s.schedules.nextDue));
  const rank = { overdue: 0, soon: 1, later: 2 };
  return rows.map((p) => {
    const unit = meters.get(p.assetId!) ?? "miles";
    const left = p.nextDueMiles === null ? Infinity : p.nextDueMiles - (readings.get(p.assetId!)?.mileage ?? 0);
    const status: keyof typeof rank = lastDay(p.nextDue, p.nextDuePrecision) < today || left <= 0 ? "overdue" : p.nextDue <= addDays(today, p.leadDays) || left <= AHEAD[unit] ? "soon" : "later";
    return { unit, id: p.id, assetId: p.assetId!, title: p.title, days: p.days, yearly: p.rule === "yearly", forWarranty: p.forWarranty, everyMiles: p.everyMiles, nextDue: p.nextDue, nextDuePrecision: p.nextDuePrecision, nextDueMiles: p.nextDueMiles, status };
  }).sort((a, b) => rank[a.status] - rank[b.status]);
}

/** Tickets for routines that are near or past their mileage, even if their date is far off. */
export async function dueByMiles(db: Db) {
  const plans = await db.select({ plan: s.schedules, timeZone: s.households.timeZone }).from(s.schedules).innerJoin(s.households, eq(s.households.id, s.schedules.householdId)).where(and(isNull(s.schedules.archivedAt), isNotNull(s.schedules.nextDueMiles), isNotNull(s.schedules.assetId)));
  const ids = plans.map((p) => p.plan.assetId!), readings = await mileages(db, ids), meters = await metersOf(db, ids);
  return plans.flatMap(({ plan, timeZone }) => {
    const left = plan.nextDueMiles! - (readings.get(plan.assetId!)?.mileage ?? 0);
    if (left > AHEAD[meters.get(plan.assetId!) ?? "miles"]) return [];
    const by = addDays(localDay(timeZone), left <= 0 ? 0 : DAYS_AHEAD);
    return [{ plan, dueOn: by < plan.nextDue ? by : plan.nextDue }];
  });
}

const pickShown = (v: typeof s.assets.$inferSelect) => ({ id: v.id, name: v.name, type: v.type, zone: v.zone, homePlanId: v.homePlanId, year: v.year, make: v.make, model: v.model, plate: v.plate, meter: meterOf(v) });
const hasEnded = (r: { expiresOn: string | null; expiresOnPrecision: Precision | null; expiresMiles: number | null }, today: string, mileage?: number) => Boolean((r.expiresOn && lastDay(r.expiresOn, r.expiresOnPrecision) < today) || (r.expiresMiles && mileage !== undefined && mileage >= r.expiresMiles));

type Renewal = typeof s.renewals.$inferSelect;
const planOf = (p: Renewal, today: string) => ({ id: p.id, title: p.title, ...p.contact, covers: p.covers, expiresOn: p.expiresOn, expiresOnPrecision: p.expiresOnPrecision, ended: Boolean(p.expiresOn && lastDay(p.expiresOn, p.expiresOnPrecision) < today) });
const homePlans = async (db: Db, who: Who) =>
  (await db.select().from(s.renewals).where(and(live(s.renewals, who), eq(s.renewals.type, "home_warranty"))).orderBy(asc(s.renewals.title))).map((p) => planOf(p, localDay(who.timeZone)));

const waterOf = async (db: Db, who: Who, assetId: string) =>
  db.select({ on: s.timeline.happenedOn, onPrecision: s.timeline.happenedOnPrecision, pressurePsi: s.timeline.pressurePsi, tdsPpm: s.timeline.tdsPpm }).from(s.timeline)
    .where(and(live(s.timeline, who), eq(s.timeline.assetId, assetId), or(isNotNull(s.timeline.pressurePsi), isNotNull(s.timeline.tdsPpm)))).orderBy(desc(s.timeline.happenedOn), desc(s.timeline.createdAt)).limit(5);

/** What the agent's get_asset adds from the binder. Empty parts are left out, so it isn't asked to explain them. */
export async function binderFacts(db: Db, who: Who, asset: typeof s.assets.$inferSelect) {
  const { vin, plate, year, homePlanId, template: _t, ...rest } = asset;
  const water = await waterOf(db, who, asset.id), plan = (await homePlans(db, who)).find((p) => p.id === homePlanId);
  return {
    asset: asset.type === "vehicle" ? { ...rest, vin, plate, year, ...(meterOf(asset) === "hours" && { countedIn: "engine hours" }) } : rest,
    routines: (await routinesOf(db, who, [asset.id])).map(({ assetId: _, days, yearly, everyMiles, nextDue, nextDuePrecision, nextDueMiles, unit, ...r }) =>
      // One sentence, because the model tends to report the date and drop the miles.
      ({ ...r, nextDue: dueText({ nextDue, nextDuePrecision, nextDueMiles }, unit), every: `${yearly ? "year, same date" : `${days} days`}${everyMiles ? ` or ${used(everyMiles, unit)}` : ""}` })),
    ...(plan && { homeWarranty: plan }),
    ...(water.length && { waterChecks: water }),
  };
}

export async function showBinder(db: Db, who: Who, name: "view_binders" | "view_binder", assetId?: string) {
  const today = localDay(who.timeZone), canEdit = who.role === "manager";
  const plans = await homePlans(db, who);
  if (name === "view_binders") {
    const found = await db.select().from(s.assets).where(live(s.assets, who)).orderBy(asc(s.assets.name));
    const readings = await mileages(db, found.filter((v) => v.type === "vehicle").map((v) => v.id)), routines = await routinesOf(db, who, found.map((v) => v.id));
    // Cover that lapsed and needs renewing. An ended warranty is only history.
    const lapsed = new Set((await db.select({ assetId: s.renewals.assetId }).from(s.renewals).where(and(live(s.renewals, who), notInArray(s.renewals.type, ["warranty", "home_warranty"]), lt(s.renewals.expiresOn, today)))).map((r) => r.assetId));
    const urgent = new Set((await db.select({ assetId: s.tickets.assetId }).from(s.tickets).where(and(live(s.tickets, who), eq(s.tickets.priority, "urgent"), notInArray(s.tickets.status, ["done", "skipped"])))).map((t) => t.assetId));
    const vendors = await db.select({ id: s.vendors.id, name: s.vendors.name, trade: s.vendors.trade, contact: s.vendors.contact, phone: s.vendors.phone, email: s.vendors.email, notes: s.vendors.notes }).from(s.vendors).where(live(s.vendors, who)).orderBy(asc(s.vendors.name));
    const services = await servicesOf(db, who, vendors.map((v) => v.id));
    return {
      home: who.home, canEdit, today, homePlans: plans, templates: TEMPLATES,
      vendors: vendors.map((v) => ({ ...v, services: services.filter((x) => x.vendorId === v.id) })),
      records: found.map((v) => ({ ...pickShown(v), template: templateOf(v).key, vin: v.vin, serialNumber: v.serialNumber, installedOn: v.installedOn, installedOnPrecision: v.installedOnPrecision, flag: urgent.has(v.id) ? "urgent" as const : lapsed.has(v.id) ? "expired" as const : null, missing: missingDetails(v), mileage: readings.get(v.id)?.mileage ?? null, next: routines.find((r) => r.assetId === v.id) ?? null })),
    };
  }
  const v = await recordOf(db, who, assetId!);
  const reading = v.type === "vehicle" ? (await mileages(db, [v.id])).get(v.id) : undefined;
  const log = await db.select({ id: s.timeline.id, type: s.timeline.type, happenedOn: s.timeline.happenedOn, happenedOnPrecision: s.timeline.happenedOnPrecision, note: s.timeline.note, costCents: s.timeline.costCents, mileage: s.timeline.mileage, pressurePsi: s.timeline.pressurePsi, tdsPpm: s.timeline.tdsPpm, vendor: s.vendors.name }).from(s.timeline).leftJoin(s.vendors, eq(s.vendors.id, s.timeline.vendorId))
    .where(and(live(s.timeline, who), eq(s.timeline.assetId, v.id))).orderBy(desc(s.timeline.happenedOn), desc(s.timeline.createdAt));
  const kept = await db.select({ id: s.renewals.id, type: s.renewals.type, title: s.renewals.title, covers: s.renewals.covers, entryId: s.renewals.timelineId, expiresOn: s.renewals.expiresOn, expiresOnPrecision: s.renewals.expiresOnPrecision, expiresMiles: s.renewals.expiresMiles, vendor: s.vendors.name }).from(s.renewals).leftJoin(s.vendors, eq(s.vendors.id, s.renewals.vendorId))
    .where(and(live(s.renewals, who), eq(s.renewals.assetId, v.id))).orderBy(sql`${s.renewals.expiresOn} asc nulls last`, asc(s.renewals.title));
  const papers = kept.map((r) => ({ ...r, ended: hasEnded(r, today, reading?.mileage) }));
  return {
    canEdit, today,
    template: templateOf(v), templates: templatesFor(v.type),
    record: { ...pickShown(v), missing: missingDetails(v), specs: v.specs, vin: v.vin, serialNumber: v.serialNumber, installedOn: v.installedOn, installedOnPrecision: v.installedOnPrecision, vendorId: v.vendorId, mileage: reading?.mileage ?? null, mileageOn: reading?.on ?? null, mileageOnPrecision: reading?.onPrecision ?? null },
    homePlan: plans.find((p) => p.id === v.homePlanId) ?? null,
    water: await waterOf(db, who, v.id),
    routines: await routinesOf(db, who, [v.id]),
    log, spentCents: log.reduce((sum, e) => sum + (e.costCents ?? 0), 0),
    warranties: papers.filter((r) => r.type === "warranty"), otherPapers: papers.filter((r) => r.type !== "warranty"),
    vendors: await db.select({ id: s.vendors.id, name: s.vendors.name }).from(s.vendors).where(live(s.vendors, who)).orderBy(asc(s.vendors.name)),
  };
}

/** A whole category: its items, their history together, and every warranty and paper on them. */
export async function showCategory(db: Db, who: Who, type: (typeof s.ASSET_TYPE)[number], entries: number) {
  const today = localDay(who.timeZone);
  const items = await db.select({ id: s.assets.id, homePlanId: s.assets.homePlanId }).from(s.assets).where(and(live(s.assets, who), eq(s.assets.type, type)));
  const ids = items.map((i) => i.id);
  if (!ids.length) return { total: 0, spentCents: 0, spentThisYearCents: 0, log: [], papers: [], last: [] };
  const mine = and(live(s.timeline, who), inArray(s.timeline.assetId, ids));
  const [spent] = await db.select({ all: sql<number>`coalesce(sum(${s.timeline.costCents}), 0)::float8`, year: sql<number>`coalesce(sum(${s.timeline.costCents}) filter (where ${s.timeline.happenedOn} >= ${`${today.slice(0, 4)}-01-01`}::date), 0)::float8` }).from(s.timeline).where(mine);
  const log = await db.select({ id: s.timeline.id, assetId: s.assets.id, item: s.assets.name, happenedOn: s.timeline.happenedOn, happenedOnPrecision: s.timeline.happenedOnPrecision, note: s.timeline.note, costCents: s.timeline.costCents, mileage: s.timeline.mileage, pressurePsi: s.timeline.pressurePsi, tdsPpm: s.timeline.tdsPpm, vendor: s.vendors.name }).from(s.timeline)
    .innerJoin(s.assets, eq(s.assets.id, s.timeline.assetId)).leftJoin(s.vendors, eq(s.vendors.id, s.timeline.vendorId)).where(mine).orderBy(desc(s.timeline.happenedOn), desc(s.timeline.createdAt)).limit(entries);
  // A mileage reading alone, or a skipped job, isn't work that was done.
  const last = await db.selectDistinctOn([s.timeline.assetId], { assetId: s.timeline.assetId, happenedOn: s.timeline.happenedOn, happenedOnPrecision: s.timeline.happenedOnPrecision, note: s.timeline.note }).from(s.timeline)
    .where(and(mine, inArray(s.timeline.type, ["service", "ticket_done"]))).orderBy(s.timeline.assetId, desc(s.timeline.happenedOn), desc(s.timeline.createdAt));
  const readings = await mileages(db, ids), meters = await metersOf(db, ids);
  const papers = await db.select({ id: s.renewals.id, assetId: s.assets.id, item: s.assets.name, type: s.renewals.type, title: s.renewals.title, covers: s.renewals.covers, expiresOn: s.renewals.expiresOn, expiresOnPrecision: s.renewals.expiresOnPrecision, expiresMiles: s.renewals.expiresMiles, vendor: s.vendors.name }).from(s.renewals)
    .innerJoin(s.assets, eq(s.assets.id, s.renewals.assetId)).leftJoin(s.vendors, eq(s.vendors.id, s.renewals.vendorId)).where(and(live(s.renewals, who), inArray(s.renewals.assetId, ids))).orderBy(sql`${s.renewals.expiresOn} asc nulls last`, asc(s.assets.name));
  return {
    total: await db.$count(s.timeline, mine), spentCents: spent!.all, spentThisYearCents: spent!.year, log: log.map((e) => ({ ...e, unit: meters.get(e.assetId) })), last,
    papers: papers.map((p) => ({ ...p, unit: meters.get(p.assetId), ended: hasEnded(p, today, readings.get(p.assetId)?.mileage) })),
  };
}

type RoutineValues = Omit<Input<"save_routine">, "assetId" | "scheduleId">;

/** When it is next due: worked out from the last time it was done, or as given. */
function nextFrom({ days, yearly, nextDue, lastDone }: RoutineValues, today: string): { nextDue: string; nextDuePrecision: Precision | null } {
  // A season's date is its own, and the last time only goes in the log.
  if (!lastDone || (yearly && nextDue)) {
    const { day, precision } = dueDay(nextDue!);
    return { nextDue: day, nextDuePrecision: precision };
  }
  const done = pastDay(lastDone, today);
  return { nextDue: snap(yearly ? nextYear(done.day) : addDays(done.day, days!), done.precision), nextDuePrecision: done.precision };
}

const planValues = (r: RoutineValues, today: string) => {
  const { days, yearly, everyMiles, nextDueMiles, nextDue: _, lastDone: _l, ...rest } = r;
  // A weekly wash shouldn't have its ticket open two weeks early.
  return { ...rest, ...nextFrom(r, today), days: days ?? null, everyMiles: everyMiles ?? null, nextDueMiles: nextDueMiles ?? null, rule: yearly ? ("yearly" as const) : ("days_after_completion" as const), leadDays: yearly ? DAYS_AHEAD : Math.min(DAYS_AHEAD, Math.floor(days! / 3)) };
};

/** "Last done" goes in the maintenance log, once. */
async function logLastDone(db: Db, who: Who, assetId: string, { title, lastDone }: RoutineValues) {
  if (!lastDone) return;
  const { day, precision } = pastDay(lastDone, localDay(who.timeZone));
  if (day > localDay(who.timeZone)) throw new Refused(`${title} can't have been last done on a day still to come.`);
  const there = await db.$count(s.timeline, and(live(s.timeline, who), eq(s.timeline.assetId, assetId), eq(s.timeline.note, title), eq(s.timeline.happenedOn, day)));
  if (!there) await db.insert(s.timeline).values({ ...base(who), type: "service", happenedOn: day, happenedOnPrecision: precision, note: title, assetId });
}

/** A date from a form as the two columns it fills. An empty one clears both. */
const installed = (said: string | undefined, today: string) => {
  const { day, precision } = said ? pastDay(said, today) : { day: null, precision: null };
  return { installedOn: day, installedOnPrecision: precision };
};
const expires = (said: string | undefined) => {
  const { day, precision } = said ? dueDay(said) : { day: null, precision: null };
  return { expiresOn: day, expiresOnPrecision: precision };
};

async function addWarranty(db: Db, who: Who, assetId: string, { lifetime: _, ...w }: Omit<Input<"save_warranty">, "assetId" | "entryId">, entryId?: string) {
  await checkLinks(db, who, { vendorId: w.vendorId });
  await db.insert(s.renewals).values({ ...base(who), ...w, ...expires(w.expiresOn), type: "warranty", assetId, timelineId: entryId });
}

/** Everything the binder page can change. Anyone in the home can log; changing a record, its routines or the home warranty, or removing a line, takes the manager. */
export async function changeBinder(db: Db, who: Who, name: keyof typeof binderActions, input: unknown): Promise<{ id: string; said: string }> {
  const parse = <N extends keyof typeof binderActions>(n: N) => {
    const checked = binderActions[n].safeParse(input);
    if (!checked.success) throw new Refused(checked.error.issues.map((i) => i.message).join(" "));
    return checked.data as Input<N>;
  };
  if (["save_vendor", "save_record", "move_record", "save_routine", "remove_from_binder", "remove_item", "save_home_plan", "remove_home_plan", "answer_setup", "open_ticket"].includes(name) && who.role !== "manager") throw new Refused("Only the manager can change this.", 403);
  switch (name) {
    case "save_service": case "remove_service": case "mark_service_done":
      return changeService(db, who, name, input);
    case "open_ticket": {
      const [row] = await db.insert(s.tickets).values({ ...base(who), ...parse(name), source: "person" }).returning({ id: s.tickets.id, title: s.tickets.title });
      return { id: row!.id, said: `Ticket opened: ${row!.title}.` };
    }
    case "answer_setup":
      return saveAnswer(db, who, parse(name));
    case "save_vendor": {
      const { vendorId, name: called, trade, contact, phone, email, notes } = parse(name);
      if (vendorId) await own(db, s.vendors, who, vendorId, "vendor");
      // Two the same would leave nobody sure which one a ticket or an email belongs to.
      const others = (await db.select({ id: s.vendors.id, name: s.vendors.name, email: s.vendors.email }).from(s.vendors).where(live(s.vendors, who))).filter((v) => v.id !== vendorId);
      if (others.some((v) => v.name.toLowerCase() === called.toLowerCase())) throw new Refused(`There is already a vendor called ${called}.`, 409);
      const taken = email && others.find((v) => v.email?.toLowerCase() === email);
      if (taken) throw new Refused(`${taken.name} already uses ${email}.`, 409);
      const values = { name: called, trade, contact: contact ?? null, phone: phone ?? null, email: email ?? null, notes: notes ?? null };
      if (vendorId) await db.update(s.vendors).set({ ...values, updatedAt: sql`now()` }).where(eq(s.vendors.id, vendorId));
      const saved = vendorId ?? (await db.insert(s.vendors).values({ ...base(who), ...values }).returning({ id: s.vendors.id }))[0]!.id;
      return { id: saved, said: `${vendorId ? "Saved" : "Added"} vendor: ${called}.` };
    }
    case "move_record": {
      const { assetId, type, template } = parse(name);
      const asset = await recordOf(db, who, assetId);
      if (asset.type === "vehicle") throw new Refused("A vehicle can't be moved to another category.");
      if (template && !templatesFor(type).some((t) => t.key === template)) throw new Refused("That template is for a different category.");
      await db.update(s.assets).set({ type, template: template ?? null, updatedAt: sql`now()` }).where(eq(s.assets.id, asset.id));
      return { id: asset.id, said: `Moved ${asset.name}.` };
    }
    case "save_record": {
      const { assetId, type, routines, mileage, template, specs, ...v } = parse(name);
      const kind = assetId ? (await recordOf(db, who, assetId)).type : type;
      if (template && !templatesFor(kind).some((t) => t.key === template)) throw new Refused("That template is for a different category.");
      await checkLinks(db, who, { vendorId: v.vendorId });
      if (assetId && template) {
        const before = await recordOf(db, who, assetId);
        // A number saved as miles must never start reading as hours, or the other way round.
        if (meterOf(before) !== meterOf({ type: before.type, template }) && ((await mileages(db, [assetId])).size || (await db.$count(s.schedules, and(live(s.schedules, who), eq(s.schedules.assetId, assetId), isNotNull(s.schedules.everyMiles)))) || (await db.$count(s.renewals, and(live(s.renewals, who), eq(s.renewals.assetId, assetId), isNotNull(s.renewals.expiresMiles)))))) {
          throw new Refused("This already has mileage or hours saved, so it can't switch between them. Remove those first.", 409);
        }
      }
      if (kind !== "vehicle" && (mileage !== undefined || routines.some((r) => r.everyMiles))) throw new Refused("Only a vehicle has mileage.");
      // The form always holds every field, so an empty one means "clear it".
      const car = kind === "vehicle" ? { vin: v.vin ?? null, plate: v.plate ?? null, year: v.year ?? null, ...(v.serialNumber !== undefined && { serialNumber: v.serialNumber }) } : { serialNumber: v.serialNumber ?? null };
      const values = { ...car, ...(template && { template }), ...(specs && { specs }), name: v.name, make: v.make ?? null, model: v.model ?? null, zone: v.zone ?? null, vendorId: v.vendorId ?? null, ...installed(v.installedOn, localDay(who.timeZone)) };
      const [row] = assetId
        ? await db.update(s.assets).set({ ...values, updatedAt: sql`now()` }).where(eq(s.assets.id, assetId)).returning({ id: s.assets.id })
        : await db.insert(s.assets).values({ ...base(who), ...values, type }).returning({ id: s.assets.id });
      if (mileage !== undefined && !assetId) await db.insert(s.timeline).values({ ...base(who), type: "note", happenedOn: localDay(who.timeZone), note: readingNote(meterOf({ type, template: template ?? null })), assetId: row!.id, mileage });
      if (routines.length) await db.insert(s.schedules).values(routines.map((r) => ({ ...base(who), ...planValues(r, localDay(who.timeZone)), assetId: row!.id })));
      for (const r of routines) await logLastDone(db, who, row!.id, r);
      return { id: row!.id, said: `${assetId ? "Saved" : "Added"}: ${v.name}${routines.length ? `, with ${routines.length} ${routines.length === 1 ? "routine" : "routines"}` : ""}.` };
    }
    case "save_home_plan": {
      const { planId, title, covers, expiresOn, assetIds, ...contact } = parse(name);
      if (planId && (await own(db, s.renewals, who, planId, "plan")).type !== "home_warranty") throw new Refused("That isn't a home warranty plan.");
      const wanted = [...new Set(assetIds)];
      if (wanted.length && (await db.$count(s.assets, and(live(s.assets, who), inArray(s.assets.id, wanted)))) !== wanted.length) throw new Refused("One of the covered items is no longer in the records.", 404);
      const values = { title, covers: covers ?? null, ...expires(expiresOn), contact };
      const [row] = planId
        ? await db.update(s.renewals).set({ ...values, updatedAt: sql`now()` }).where(eq(s.renewals.id, planId)).returning({ id: s.renewals.id })
        : await db.insert(s.renewals).values({ ...base(who), ...values, type: "home_warranty" }).returning({ id: s.renewals.id });
      await db.update(s.assets).set({ homePlanId: null }).where(and(live(s.assets, who), eq(s.assets.homePlanId, row!.id)));
      if (wanted.length) await db.update(s.assets).set({ homePlanId: row!.id }).where(and(live(s.assets, who), inArray(s.assets.id, wanted)));
      return { id: row!.id, said: `Home warranty saved: ${title}, covering ${wanted.length} ${wanted.length === 1 ? "item" : "items"}.` };
    }
    case "remove_home_plan": {
      const { planId } = parse(name);
      if ((await own(db, s.renewals, who, planId, "plan")).type !== "home_warranty") throw new Refused("That isn't a home warranty plan.");
      await db.update(s.assets).set({ homePlanId: null }).where(and(live(s.assets, who), eq(s.assets.homePlanId, planId)));
      await db.update(s.renewals).set({ archivedAt: sql`now()`, updatedAt: sql`now()` }).where(eq(s.renewals.id, planId));
      return { id: planId, said: "Home warranty removed." };
    }
    case "add_mileage": {
      const { assetId, mileage, happenedOn } = parse(name);
      const v = await recordOf(db, who, assetId, true), meter = meterOf(v);
      if (happenedOn > localDay(who.timeZone)) throw new Refused("That day hasn't happened yet.");
      await checkReading(db, who, assetId, happenedOn, mileage);
      const [row] = await db.insert(s.timeline).values({ ...base(who), type: "note", happenedOn, note: readingNote(meter), assetId, mileage }).returning({ id: s.timeline.id });
      return { id: row!.id, said: `Saved: ${v.name} at ${used(mileage, meter)}.` };
    }
    case "log_work": {
      const { warranty: w, ...entry } = parse(name);
      const asset = await recordOf(db, who, entry.assetId, entry.mileage !== undefined || w?.expiresMiles !== undefined);
      const row = await logWork(db, who, entry);
      if (w) await addWarranty(db, who, entry.assetId, { ...w, vendorId: w.vendorId ?? entry.vendorId }, row.id);
      return { id: row.id, said: `Logged: ${row.note}.${w ? " Its warranty is saved." : ""}${"routine" in row && row.nextDue ? ` ${row.routine} is next due ${dueText(row, meterOf(asset))}.` : ""}` };
    }
    case "save_warranty": {
      const { assetId, entryId, ...w } = parse(name);
      await recordOf(db, who, assetId, w.expiresMiles !== undefined);
      if (entryId && (await own(db, s.timeline, who, entryId, "log entry")).assetId !== assetId) throw new Refused("That log entry belongs to something else.");
      await addWarranty(db, who, assetId, w, entryId);
      return { id: assetId, said: `Warranty saved: ${w.title}.` };
    }
    case "save_routine": {
      const { assetId, scheduleId, ...r } = parse(name);
      const meter = meterOf(await recordOf(db, who, assetId, r.everyMiles !== undefined));
      if (scheduleId && (await own(db, s.schedules, who, scheduleId, "routine")).assetId !== assetId) throw new Refused("That routine belongs to something else.");
      const values = planValues(r, localDay(who.timeZone));
      const [row] = scheduleId
        ? await db.update(s.schedules).set({ ...values, updatedAt: sql`now()` }).where(eq(s.schedules.id, scheduleId)).returning({ id: s.schedules.id })
        : await db.insert(s.schedules).values({ ...base(who), ...values, assetId }).returning({ id: s.schedules.id });
      await logLastDone(db, who, assetId, r);
      return { id: row!.id, said: `Routine saved: ${r.title}, next due ${dueText(values, meter)}.` };
    }
    case "remove_item": {
      const asset = await recordOf(db, who, parse(name).assetId);
      const open = and(live(s.tickets, who), eq(s.tickets.assetId, asset.id), notInArray(s.tickets.status, ["done", "skipped"]));
      const jobs = await db.select({ title: s.tickets.title, scheduleId: s.tickets.scheduleId, visitEnd: s.tickets.visitEnd }).from(s.tickets).where(open);
      // A booked visit is on the calendar, so it has to be called off where the calendar hears about it.
      const booked = jobs.find((j) => j.visitEnd && new Date(j.visitEnd) > new Date());
      if (booked) throw new Refused(`A visit is booked for ${asset.name}: ${booked.title}. Cancel the visit first.`, 409);
      const gone = { archivedAt: sql`now()`, updatedAt: sql`now()` };
      await db.update(s.schedules).set(gone).where(and(live(s.schedules, who), eq(s.schedules.assetId, asset.id)));
      await db.update(s.renewals).set(gone).where(and(live(s.renewals, who), eq(s.renewals.assetId, asset.id)));
      await db.update(s.tickets).set({ status: "skipped", skipReason: "The item was removed.", updatedAt: sql`now()` }).where(and(open, isNotNull(s.tickets.scheduleId)));
      await db.update(s.assets).set(gone).where(eq(s.assets.id, asset.id));
      const kept = jobs.filter((j) => !j.scheduleId).length;
      return { id: asset.id, said: `Removed: ${asset.name}.${kept ? ` ${kept === 1 ? "A job you opened for it stays" : `${kept} jobs you opened for it stay`} open.` : ""}` };
    }
    case "remove_from_binder": {
      const { assetId, kind, id: line } = parse(name);
      const table = { entry: s.timeline, warranty: s.renewals, routine: s.schedules }[kind] as typeof s.timeline;
      if ((await own(db, table, who, line, kind)).assetId !== assetId) throw new Refused("That belongs to something else.");
      const gone = { archivedAt: sql`now()`, updatedAt: sql`now()` };
      await db.update(table).set(gone).where(eq(table.id, line));
      if (kind === "entry") await db.update(s.renewals).set(gone).where(and(live(s.renewals, who), eq(s.renewals.timelineId, line)));
      return { id: line, said: { entry: "Log entry removed, with any warranty on it.", warranty: "Warranty removed.", routine: "Routine removed. If it has a ticket open, that stays open." }[kind] };
    }
  }
}
