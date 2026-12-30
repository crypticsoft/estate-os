// Dates are plain "YYYY-MM-DD" text from the household's calendar, so no time zone can shift them.
const utc = (day: string) => new Date(`${day}T00:00:00Z`);

export const addDays = (day: string, n: number) => new Date(utc(day).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export const weekOf = (day: string) => Array.from({ length: 7 }, (_, i) => addDays(day, i - utc(day).getUTCDay()));
export const showDay = (day: string, options: Intl.DateTimeFormatOptions) => utc(day).toLocaleDateString("en-US", { timeZone: "UTC", ...options });

/** "2026-12-27 14:05", as the household's clock shows it, written "Dec 27, 2:05 PM". */
export const showTime = (at: string) => `${showDay(at.slice(0, 10), { month: "short", day: "numeric" })}, ${clock(Number(at.slice(11, 13)) * 60 + Number(at.slice(14, 16)))}`;

export function clock(minutes: number) {
  const hour = Math.floor(minutes / 60) % 24;
  const rest = minutes % 60;
  return `${hour % 12 || 12}${rest ? `:${String(rest).padStart(2, "0")}` : ""} ${hour < 12 ? "AM" : "PM"}`;
}
