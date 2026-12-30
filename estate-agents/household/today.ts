// The daily check-in: what is on the calendar, what came in, what the home needs, and what waits for a yes.
// It is read straight from the records, so it can't say anything they don't.
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import { routinesOf } from "./binder.ts";
import { lastDay } from "./approx.ts";
import type { Db } from "./db.ts";
import { mailboxOf } from "./gmail.ts";
import * as s from "./schema.ts";
import { servicesDue } from "./services.ts";
import { addDays, live, localDay, type Who } from "./store.ts";
import { homeTime, onEachDay } from "./time.ts";

const VISIT_DAYS = 7, JOB_DAYS = 7, CARE_DAYS = 30, ENDING_DAYS = 60, FEW = 6;

export async function showToday(db: Db, who: Who) {
  const { timeZone } = who, today = localDay(timeZone), now = new Date().toISOString();
  const open = and(live(s.tickets, who), notInArray(s.tickets.status, ["done", "skipped"]));
  const localDate = (column: typeof s.tickets.visitStart) => sql`(${column} at time zone ${timeZone})::date`;

  const visits = await db.select({ id: s.tickets.id, title: s.tickets.title, status: s.tickets.status, vendor: s.vendors.name, asset: s.assets.name, start: s.tickets.visitStart, end: s.tickets.visitEnd }).from(s.tickets)
    .leftJoin(s.vendors, eq(s.vendors.id, s.tickets.vendorId)).leftJoin(s.assets, eq(s.assets.id, s.tickets.assetId))
    // Today's stay all day. One that began earlier stays until it ends.
    .where(and(live(s.tickets, who), sql`${s.tickets.status} <> 'skipped'`, isNotNull(s.tickets.visitStart), sql`${localDate(s.tickets.visitStart)} <= ${addDays(today, VISIT_DAYS - 1)}::date`, or(gt(s.tickets.visitEnd, now), sql`${localDate(s.tickets.visitStart)} = ${today}::date`))).orderBy(asc(s.tickets.visitStart));

  const items = await db.select({ id: s.assets.id, name: s.assets.name }).from(s.assets).where(live(s.assets, who));
  const names = new Map(items.map((a) => [a.id, a.name]));
  const care = (await routinesOf(db, who, [...names.keys()])).filter((r) => r.status !== "later" || r.nextDue <= addDays(today, CARE_DAYS));
  const booked = care.length ? await db.select({ scheduleId: s.tickets.scheduleId, start: s.tickets.visitStart }).from(s.tickets).where(and(open, inArray(s.tickets.scheduleId, care.map((r) => r.id)), gt(s.tickets.visitEnd, now))) : [];

  // Routine care is listed on its own, so its tickets aren't repeated here.
  const jobs = and(open, isNull(s.tickets.scheduleId), isNull(s.tickets.visitStart), or(isNull(s.tickets.dueOn), lte(s.tickets.dueOn, addDays(today, JOB_DAYS))));
  const ending = await db.select({ id: s.renewals.id, title: s.renewals.title, type: s.renewals.type, assetId: s.renewals.assetId, expiresOn: sql<string>`${s.renewals.expiresOn}`, expiresOnPrecision: s.renewals.expiresOnPrecision }).from(s.renewals)
    .where(and(live(s.renewals, who), sql`${s.renewals.expiresOn} between ${addDays(today, -30)}::date and ${addDays(today, ENDING_DAYS)}::date`)).orderBy(asc(s.renewals.expiresOn), asc(s.renewals.title));

  const mail = await db.select({ id: s.messages.id, subject: s.messages.subject, address: s.messages.address, knownSender: s.messages.knownSender, paymentWarning: s.messages.paymentWarning, status: s.messages.status, vendor: s.vendors.name, at: s.messages.createdAt }).from(s.messages).leftJoin(s.vendors, eq(s.vendors.id, s.messages.vendorId))
    .where(and(live(s.messages, who), eq(s.messages.direction, "in"))).orderBy(desc(s.messages.createdAt)).limit(5);
  const waiting = (status: "awaiting_approval" | "to_triage" | "sending") => db.$count(s.messages, and(live(s.messages, who), eq(s.messages.status, status), status === "sending" ? sql`${s.messages.decidedAt} < now() - interval '1 minute'` : undefined));
  const box = mailboxOf(who.householdId);

  return {
    home: who.home, now: homeTime(timeZone, new Date()), today,
    waiting: { drafts: await waiting("awaiting_approval"), unsure: await waiting("sending"), emails: await waiting("to_triage") },
    visits: visits.map(({ start, end, status, ...v }) => ({ ...v, done: status === "done", over: new Date(end!) <= new Date(), pieces: onEachDay(timeZone, start!, end!) })),
    jobs: { total: await db.$count(s.tickets, jobs), overdue: await db.$count(s.tickets, and(jobs, sql`${s.tickets.dueOn} < ${today}::date`)), list: (await db.select({ id: s.tickets.id, title: s.tickets.title, dueOn: s.tickets.dueOn, priority: s.tickets.priority }).from(s.tickets).where(jobs).orderBy(asc(s.tickets.dueOn), asc(s.tickets.title)).limit(FEW)) },
    mail: { connected: Boolean(box), problem: box?.problem ?? null, latest: mail.map(({ knownSender, status, at, vendor, ...m }) => ({ ...m, vendor: knownSender ? vendor : null, waiting: status === "to_triage", at: homeTime(timeZone, at) })) },
    care: care.map((r) => {
      const visit = booked.find((b) => b.scheduleId === r.id)?.start;
      return { id: r.id, assetId: r.assetId, item: names.get(r.assetId)!, title: r.title, nextDue: r.nextDue, nextDuePrecision: r.nextDuePrecision, nextDueMiles: r.nextDueMiles, unit: r.unit, status: r.status, forWarranty: r.forWarranty, visitAt: visit ? homeTime(timeZone, visit) : null };
    }),
    canEdit: who.role === "manager",
    services: await servicesDue(db, who, addDays(today, CARE_DAYS)),
    ending: ending.map((r) => ({ ...r, item: r.assetId ? (names.get(r.assetId) ?? null) : null, ended: lastDay(r.expiresOn, r.expiresOnPrecision) < today })),
  };
}
