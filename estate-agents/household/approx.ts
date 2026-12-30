// Dates people only half remember. The column still holds a real day, so sorting and reminders work,
// and the precision beside it says how much of that day is real.
import { z } from "zod";

export const PRECISION = ["month", "year", "about"] as const;
export type Precision = (typeof PRECISION)[number];

/** What a form sends: a day "2026-11-14", a month "2026-11", a year "2022", or about a year "~2022". */
export const saidDate = z.string().refine((v) => z.iso.date().safeParse(v).success || /^(\d{4}-(0[1-9]|1[0-2])|~?(19|20)\d\d)$/.test(v), "Give a day, a month or a year.");

const precisionOf = (said: string): Precision | null => (said.startsWith("~") ? "about" : said.length === 4 ? "year" : said.length === 7 ? "month" : null);

/** The day to file it under. Something still due uses the 1st, so the reminder comes early. */
export function dueDay(said: string): { day: string; precision: Precision | null } {
  const precision = precisionOf(said);
  return { day: precision === "month" ? `${said}-01` : precision ? `${said.slice(-4)}-07-01` : said, precision };
}

/** Something that already happened uses the middle of the month or year, but never a day still to come. */
export function pastDay(said: string, today: string): { day: string; precision: Precision | null } {
  const precision = precisionOf(said);
  if (!precision) return { day: said, precision };
  const day = precision === "month" ? `${said}-15` : `${said.slice(-4)}-07-01`;
  const started = day.slice(0, precision === "month" ? 7 : 4) <= today.slice(0, precision === "month" ? 7 : 4);
  return { day: day > today && started ? today : day, precision };
}

/** Moves a worked-out due date to the stand-in day for how exact it is. */
export const snap = (day: string, precision: Precision | null) => (precision === "month" ? `${day.slice(0, 7)}-01` : precision ? `${day.slice(0, 4)}-07-01` : day);

/** The last day it could mean. Nothing is called overdue or ended before then. */
export function lastDay(day: string, precision: Precision | null) {
  if (!precision) return day;
  if (precision !== "month") return `${day.slice(0, 4)}-12-31`;
  return new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).toISOString().slice(0, 10);
}

/** "Nov 26, 2026", "Nov 2026", "2022" or "about 2022". The made-up day is never shown. */
export function showDay(day: string, precision?: Precision | null) {
  if (precision === "year") return day.slice(0, 4);
  if (precision === "about") return `about ${day.slice(0, 4)}`;
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...(precision === "month" ? { month: "short", year: "numeric" } : { dateStyle: "medium" }) });
}
