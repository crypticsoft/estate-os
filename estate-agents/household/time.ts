// All conversion between the household's clock and UTC happens here. Agents never do it.

/** Visits are normally offered between these hours, on weekdays, on the household's clock. */
export const VISIT_HOURS = { from: 9, to: 17 } as const;

/** The household's clock at one moment, as "YYYY-MM-DD HH:MM". */
export function homeTime(timeZone: string, at: Date | string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at));
  const part = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${part.year}-${part.month}-${part.day} ${part.hour}:${part.minute}`;
}

/**
 * The moment the household's clock shows this date ("YYYY-MM-DD") and time ("HH:MM"). Undefined if it never
 * does, because the clocks skip that hour. If it happens twice, when clocks go back, this is the first one.
 */
export function momentAt(timeZone: string, date: string, time: string): Date | undefined {
  const asUtc = Date.parse(`${date}T${time}:00Z`);
  const offsetNear = (at: number) => Date.parse(`${homeTime(timeZone, new Date(at)).replace(" ", "T")}:00Z`) - at;
  // The offsets a day either side cover both sides of any clock change.
  const tries = [asUtc - 86_400_000, asUtc + 86_400_000].map((at) => asUtc - offsetNear(at));
  const right = tries.filter((at) => homeTime(timeZone, new Date(at)) === `${date} ${time}`);
  return right.length ? new Date(Math.min(...right)) : undefined;
}

/** One stretch of time as the household's clock shows it, cut at midnight: the day, and minutes after midnight. */
export function onEachDay(timeZone: string, start: Date | string, end: Date | string) {
  const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
  const [first, startClock] = homeTime(timeZone, start).split(" ") as [string, string];
  const [last, endClock] = homeTime(timeZone, end).split(" ") as [string, string];
  const pieces: { date: string; from: number; to: number }[] = [];
  for (let date = first; date <= last; date = new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) {
    const piece = { date, from: date === first ? minutes(startClock) : 0, to: date === last ? minutes(endClock) : 1440 };
    if (piece.to > piece.from) pieces.push(piece);
  }
  return pieces;
}

const isWeekend = (date: string) => [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());

/** Why a visit is at an unusual time, or undefined if it isn't. */
export function unusualTime(timeZone: string, start: Date, end: Date) {
  const [day, from] = homeTime(timeZone, start).split(" ") as [string, string];
  const [lastDay, to] = homeTime(timeZone, end).split(" ") as [string, string];
  const pad = (hour: number) => `${String(hour).padStart(2, "0")}:00`;
  const reasons = [
    ...(isWeekend(day) ? ["on a weekend"] : []),
    ...(from < pad(VISIT_HOURS.from) || to > pad(VISIT_HOURS.to) || lastDay !== day ? ["outside the usual 9 AM to 5 PM"] : []),
  ];
  return reasons.length ? reasons.join(" and ") : undefined;
}

/**
 * Checks a time zone and returns its standard spelling. Only places are allowed, such as "America/New_York":
 * a fixed offset or "EST" would be an hour wrong for half the year.
 */
export function checkTimeZone(timeZone: string) {
  const say = (problem: string) => new Error(`"${timeZone}" ${problem}. Use a place name such as "America/New_York" or "America/Los_Angeles".`);
  let zone: string;
  try {
    zone = new Intl.DateTimeFormat("en-US", { timeZone }).resolvedOptions().timeZone;
  } catch {
    throw say("is not a time zone");
  }
  // Judge the name as given too: "EST" is accepted, but turns into Panama's zone, which never changes its clocks.
  if (![timeZone, zone].every((name) => /^[a-z_]+\//i.test(name) && !/^etc\//i.test(name))) throw say("isn't the name of a place");
  return zone;
}
