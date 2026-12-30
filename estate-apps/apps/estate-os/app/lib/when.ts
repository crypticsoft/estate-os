// Dates people only half remember. The records file them under a real day and say how much of it is real.
import { showDay } from "./dates";

export type Precision = "month" | "year" | "about";

/** "Nov 26, 2026", "Nov 2026", "2022" or "about 2022". */
export function date(day: string, precision?: Precision | null) {
  if (precision === "year") return day.slice(0, 4);
  if (precision === "about") return `about ${day.slice(0, 4)}`;
  return showDay(day, { month: "short", year: "numeric", ...(precision !== "month" && { day: "numeric" }) });
}

/** A saved date as a form sends it back, so saving again never turns a guess into an exact day. */
export function said(day: string | null | undefined, precision?: Precision | null) {
  if (!day) return "";
  if (precision === "month") return day.slice(0, 7);
  return precision ? `${precision === "about" ? "~" : ""}${day.slice(0, 4)}` : day;
}
