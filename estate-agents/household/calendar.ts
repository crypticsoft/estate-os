// Keeps the household and its Google calendar in step: busy times come in, approved visits go out.
import { createHash } from "node:crypto";
import { and, eq, gt, isNotNull, isNull } from "drizzle-orm";
import type { Db } from "./db.ts";
import type { Busy, Google } from "./google.ts";
import * as s from "./schema.ts";
import { SECRETS } from "./secrets.ts";

export type Calendars = { busy: string[]; visits?: string };
const FROM_GOOGLE = "google-calendar";
const DAYS_AHEAD = 180;
const MINUTE = 60_000;
const READ_EVERY = 5 * MINUTE;
const STALE_AFTER = 20 * MINUTE;

/** When each connected household's calendar was last read. A household that isn't here has no calendar. */
const lastRead = new Map<string, { at: number; until: number }>();

/** What to tell the manager when the calendar can't vouch for a time. Undefined if all is well or none is connected. */
export function calendarDoubt(householdId: string, end?: Date, now = Date.now()) {
  const read = lastRead.get(householdId);
  if (!read) return undefined;
  if (now - read.at > STALE_AFTER) return "The Google calendar could not be checked recently, so this may clash with something on it.";
  if (end && end.getTime() > read.until) return "This is too far ahead for the Google calendar to have been checked.";
  return undefined;
}

function joined(busy: Busy[]) {
  const out: Busy[] = [];
  for (const b of [...busy].sort((x, y) => x.start.getTime() - y.start.getTime())) {
    const last = out.at(-1);
    if (last && b.start <= last.end) last.end = new Date(Math.max(last.end.getTime(), b.end.getTime()));
    else if (b.end > b.start) out.push({ ...b });
  }
  return out;
}

/** Replaces the busy times that came from Google. If Google can't be read, the last known ones stay. */
export async function readBusyTimes(db: Db, householdId: string, client: Google, calendars: string[]) {
  const now = Date.now();
  const until = now + DAYS_AHEAD * 86_400_000;
  const busy = joined(await client.busyTimes(calendars, new Date(now), new Date(until)));
  await db.transaction(async (tx) => {
    await tx.delete(s.busyTimes).where(and(eq(s.busyTimes.householdId, householdId), eq(s.busyTimes.createdBy, FROM_GOOGLE)));
    for (let i = 0; i < busy.length; i += 500)
      await tx.insert(s.busyTimes).values(busy.slice(i, i + 500).map((b) => ({ householdId, createdBy: FROM_GOOGLE, startsAt: b.start.toISOString(), endsAt: b.end.toISOString() })));
  });
  lastRead.set(householdId, { at: now, until });
  return busy.length;
}

/** The same ticket always gets the same id, so sending twice can't make two events. Google allows only a-v and 0-9. */
const eventId = (householdId: string, ticketId: string) => `estate${createHash("sha256").update(`${householdId}:${ticketId}`).digest("hex").slice(0, 40)}`;

/** Sends new and moved visits to Google, and removes ones that are off. Only the title and times are sent. */
export async function sendVisits(db: Db, householdId: string, client: Google, calendar: string) {
  const now = new Date().toISOString();
  const visits = await db.select().from(s.tickets).where(and(eq(s.tickets.householdId, householdId), isNull(s.tickets.archivedAt), eq(s.tickets.status, "scheduled"), isNotNull(s.tickets.visitStart), gt(s.tickets.visitEnd, now)));
  const known = await db.select({ event: s.visitEvents, ticket: s.tickets }).from(s.visitEvents).innerJoin(s.tickets, eq(s.tickets.id, s.visitEvents.ticketId)).where(eq(s.visitEvents.householdId, householdId));
  const count = { sent: 0, removed: 0 };
  for (const t of visits) {
    const event = { id: eventId(householdId, t.id), title: SECRETS.test(t.title) ? "House visit" : `Visit: ${t.title}`, start: new Date(t.visitStart!), end: new Date(t.visitEnd!) };
    const sent = JSON.stringify([event.title, event.start, event.end]);
    const before = known.find((k) => k.event.ticketId === t.id)?.event;
    if (before?.sent === sent && before.calendar === calendar) continue;
    if (before && before.calendar !== calendar) await client.deleteEvent(before.calendar, before.eventId);
    await client.saveEvent(calendar, event);
    const saved = { calendar, eventId: event.id, sent };
    await db.insert(s.visitEvents).values({ householdId, createdBy: FROM_GOOGLE, ticketId: t.id, ...saved }).onConflictDoUpdate({ target: s.visitEvents.ticketId, set: saved });
    count.sent++;
  }
  for (const { event, ticket } of known) {
    // Finished visits stay on the calendar as a record of what happened.
    if (ticket.status !== "skipped" && !ticket.archivedAt && ticket.visitStart) continue;
    await client.deleteEvent(event.calendar, event.eventId);
    await db.delete(s.visitEvents).where(eq(s.visitEvents.id, event.id));
    count.removed++;
  }
  return count;
}

/** Starts keeping one person's household in step. A Google problem is reported, and never stops the service. */
export async function connectCalendar(db: Db, userId: string, client: Google, calendars: Calendars, every = MINUTE) {
  const [member] = await db.select({ householdId: s.members.householdId }).from(s.members).where(and(eq(s.members.userId, userId), isNull(s.members.archivedAt)));
  if (!member) throw new Error("There is no household to connect a calendar to.");
  const { householdId } = member;
  // From here on, silence would look like "nothing is busy", so doubt is shown until the first read works.
  lastRead.set(householdId, { at: 0, until: 0 });
  let nextRead = 0, running = false;
  const problem = (error: unknown) => console.error(`[calendar] ${(error as Error).message}`);
  const step = async () => {
    if (running) return;
    running = true;
    try {
      if (Date.now() >= nextRead) {
        nextRead = Date.now() + READ_EVERY;
        const first = !lastRead.get(householdId)?.at;
        await readBusyTimes(db, householdId, client, calendars.busy).then((n) => first && console.log(`[calendar] connected, ${n} busy time(s) found`), problem);
      }
      if (calendars.visits) await sendVisits(db, householdId, client, calendars.visits).then((n) => (n.sent || n.removed) && console.log(`[calendar] visits sent: ${n.sent}, removed: ${n.removed}`), problem);
    } finally {
      running = false;
    }
  };
  await step();
  const timer = setInterval(step, every);
  timer.unref();
  return { step, stop: () => { clearInterval(timer); lastRead.delete(householdId); } };
}
