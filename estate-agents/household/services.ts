// What a company does or charges for on a regular basis. It is a note with a next date; nothing is paid from here.
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { showDay } from "./approx.ts";
import type { Db } from "./db.ts";
import * as s from "./schema.ts";
import { base, live, own, Refused, type Who } from "./store.ts";

const id = z.string().min(1);

export const serviceActions = {
  save_service: z.strictObject({ serviceId: id.optional(), vendorId: id, description: z.string().trim().min(1).max(150), every: z.int().min(1, "How often must be at least 1.").max(520), unit: z.enum(["week", "month", "year"]), feeCents: z.int().min(0).max(100_000_000).optional(), nextDue: z.iso.date().optional() }),
  remove_service: z.strictObject({ serviceId: id }),
  /** `dueOn` is the date being marked, so pressing twice can't move it twice. */
  mark_service_done: z.strictObject({ serviceId: id, dueOn: z.iso.date() }),
} as const;

/** One interval on from a date. The 31st of a month lands on the last day of a shorter one. */
export function after(day: string, every: number, unit: "week" | "month" | "year") {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  if (unit === "week") return new Date(Date.UTC(y, m - 1, d + 7 * every)).toISOString().slice(0, 10);
  const months = m - 1 + every * (unit === "year" ? 12 : 1);
  const last = new Date(Date.UTC(y, months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, months, Math.min(d, last))).toISOString().slice(0, 10);
}

export const howOften = (every: number, unit: string) => (every === 1 ? `every ${unit}` : `every ${every} ${unit}s`);

const shown = { id: s.vendorServices.id, vendorId: s.vendorServices.vendorId, description: s.vendorServices.description, every: s.vendorServices.every, unit: s.vendorServices.unit, feeCents: s.vendorServices.feeCents, nextDue: s.vendorServices.nextDue };

export const servicesOf = async (db: Db, who: Who, vendorIds: string[]) =>
  vendorIds.length ? db.select(shown).from(s.vendorServices).where(and(live(s.vendorServices, who), inArray(s.vendorServices.vendorId, vendorIds))).orderBy(sql`${s.vendorServices.nextDue} asc nulls last`, asc(s.vendorServices.description)) : [];

/** Those due by a day, late ones included. */
export const servicesDue = (db: Db, who: Who, by: string) =>
  db.select({ ...shown, vendor: s.vendors.name }).from(s.vendorServices).innerJoin(s.vendors, eq(s.vendors.id, s.vendorServices.vendorId))
    .where(and(live(s.vendorServices, who), live(s.vendors, who), lte(s.vendorServices.nextDue, by))).orderBy(asc(s.vendorServices.nextDue), asc(s.vendors.name));

export async function changeService(db: Db, who: Who, name: keyof typeof serviceActions, input: unknown) {
  if (who.role !== "manager") throw new Refused("Only the manager can change this.", 403);
  const checked = serviceActions[name].safeParse(input);
  if (!checked.success) throw new Refused(checked.error.issues.map((i) => i.message).join(" "));

  if (name === "save_service") {
    const { serviceId, vendorId, description, every, unit, feeCents, nextDue } = checked.data as z.infer<typeof serviceActions.save_service>;
    await own(db, s.vendors, who, vendorId, "vendor");
    if (serviceId) await own(db, s.vendorServices, who, serviceId, "service");
    const values = { vendorId, description, every, unit, feeCents: feeCents ?? null, nextDue: nextDue ?? null };
    if (serviceId) await db.update(s.vendorServices).set({ ...values, updatedAt: sql`now()` }).where(eq(s.vendorServices.id, serviceId));
    const saved = serviceId ?? (await db.insert(s.vendorServices).values({ ...base(who), ...values }).returning({ id: s.vendorServices.id }))[0]!.id;
    return { id: saved, said: `Saved: ${description}, ${howOften(every, unit)}.` };
  }

  const { serviceId, dueOn } = checked.data as { serviceId: string; dueOn?: string };
  const row = await own(db, s.vendorServices, who, serviceId, "service");
  if (name === "remove_service") {
    await db.update(s.vendorServices).set({ archivedAt: sql`now()` }).where(eq(s.vendorServices.id, row.id));
    return { id: row.id, said: `Removed: ${row.description}.` };
  }
  if (row.nextDue !== dueOn) throw new Refused("That one was already marked, or its date has changed.", 409);
  const nextDue = after(dueOn, row.every, row.unit);
  await db.update(s.vendorServices).set({ nextDue, updatedAt: sql`now()` }).where(eq(s.vendorServices.id, row.id));
  return { id: row.id, said: `Done: ${row.description}. Next ${showDay(nextDue)}.` };
}
