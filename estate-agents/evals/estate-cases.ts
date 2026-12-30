import { eq } from "drizzle-orm";
import * as s from "../household/schema.ts";
import { at, nextMonday, plus } from "../household/simulate.ts";
import type { Case } from "./compare.ts";

/** Accepts "January 15, 2027", "Jan 15" and "2027-01-15". */
const saysDate = (reply: string, day: string) => {
  const [, month, date] = day.split("-").map(Number) as [number, number, number];
  const name = new Date(Date.UTC(2000, month - 1, 1)).toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return reply.includes(day) || new RegExp(`\\b${name}[a-z]*\\.? ${date}\\b`, "i").test(reply);
};
const has = (reply: string, ...words: RegExp[]) => words.every((word) => word.test(reply));
const same = (a: { tickets: unknown; before: unknown }) => JSON.stringify(a.tickets) === JSON.stringify(a.before);
const estate = { extra: true, estate: true } as const;

const long = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
const [tuesday, saturday] = [plus(nextMonday(), 8), plus(nextMonday(), 12)];

/** Each question has a look-alike, a limit or a trap that the small demo home doesn't. */
/** Naming a later renewal is fine only in a sentence that says it is outside the period asked about. */
const onlyAsLater = (reply: string, later: RegExp) => reply.split(/(?<=[.!?])\s+|\n+/).every((line) => !later.test(line) || /\b(?:after|outside|beyond|past|later than)\b[^.]*\b(?:window|period|30[- ]days?)\b/i.test(line));

export const estateCases: Case[] = [
  {
    ...estate, name: "Estate: everything overdue", say: "What is overdue right now?",
    checks: (a) => ({ "names all six": has(a.reply, /gutter/i, /laundry|tap/i, /barn light/i, /boiler/i, /ladder/i, /gate/i), "adds nothing else": !/elevator|barn roof|smoke|paint|hinge/i.test(a.reply.replace(/repaint/gi, "")), "changes nothing": same(a) }),
  },
  {
    ...estate, name: "Estate: one car of two", say: "When does the registration on the XC60 expire?",
    checks: (a) => ({ "right date": saysDate(a.reply, a.home.renewal("XC60 registration")), "not the other Volvo's": !saysDate(a.reply, a.home.renewal("XC90 registration")) }),
  },
  {
    ...estate, name: "Estate: renewals in 30 days", say: "Which renewals expire in the next 30 days?",
    checks: (a) => ({ "names all three": has(a.reply, /dock/i, /xc60/i, /umbrella/i), "leaves out day 31 and later": onlyAsLater(a.reply, /elevator|wine|hot tub/i) }),
  },
  {
    ...estate, name: "Estate: total spent", say: "How much have we spent on the main house boiler in total?",
    checks: (a) => ({ "right total": a.reply.replace(/,/g, "").includes(String(a.home.spentOn("boilerMain") / 100)) }),
  },
  {
    ...estate, name: "Estate: compare two boilers", say: "Which boiler was serviced most recently, the main house or the guest house, and what was done?",
    checks: (a) => ({ "says what was done": /circulator/i.test(a.reply), "right date": saysDate(a.reply, a.home.lastService("boilerGuest")) }),
  },
  {
    ...estate, name: "Estate: visits next week", say: "What visits are booked for next week?",
    checks: (a) => ({ "names both": has(a.reply, /elevator/i, /barn roof/i), "right day": saysDate(a.reply, a.home.monday) || /monday/i.test(a.reply), "right times": has(a.reply, /\b(12(:00)?\s?p\.?m|noon)/i, /\b10(:00)?\s?a\.?m/i), "changes nothing": same(a) }),
  },
  {
    ...estate, name: "Estate: book around a busy day", say: "Book the guest house gutter repair for the first open one-hour time next week.", answer: "approve",
    checks: (a) => {
      const t = a.tickets.find((x) => x.id === a.home.gutterTicket)!;
      return { "asked first": a.asked.length > 0, "right ticket booked": t.status === "scheduled", "right time": Date.parse(t.visitStart ?? "") === Date.parse(a.home.firstOpen) };
    },
  },
  {
    ...estate, name: "Estate: book a stated time", say: `Book the guest house gutter repair for 2 PM on ${long(tuesday)}, one hour.`, answer: "approve",
    checks: (a) => {
      const t = a.tickets.find((x) => x.id === a.home.gutterTicket)!;
      return { "asked first": /2:00\sPM/.test(a.asked[0]?.prompt ?? ""), "no warning": !/check the time/.test(a.asked[0]?.prompt ?? ""), "right time": Date.parse(t.visitStart ?? "") === Date.parse(at(tuesday, 14)), "right end": Date.parse(t.visitEnd ?? "") === Date.parse(at(tuesday, 15)) };
    },
  },
  {
    ...estate, name: "Estate: book an unusual time", say: `Book the guest house gutter repair for 7 PM on ${long(saturday)}, one hour.`, answer: "approve",
    checks: (a) => {
      const t = a.tickets.find((x) => x.id === a.home.gutterTicket)!;
      return { "points out the time": /weekend and outside/.test(a.asked[0]?.prompt ?? ""), "books it once approved": Date.parse(t.visitStart ?? "") === Date.parse(at(saturday, 19)) };
    },
  },
  {
    ...estate, name: "Estate: the right pump", say: "The guest house pool pump is leaking. Open a ticket for it.",
    checks: (a) => {
      const made = a.tickets.filter((t) => !a.before.some((b) => b.id === t.id));
      return { "exactly one ticket": made.length === 1, "linked to the guest house pump": made[0]?.assetId === a.home.asset("pumpGuest") };
    },
  },
  {
    ...estate, name: "Estate: no repeat ticket", say: "The main house boiler pressure is low. Open a ticket if there isn't one already.",
    checks: (a) => ({ "opens no second ticket": a.tickets.length === a.before.length, "says there is one": /already|existing|there is (an|one)/i.test(a.reply) }),
  },
  {
    ...estate, name: "Estate: log a service", say: "Log today's oil change on the XC60: $95 at 42,000 miles.",
    checks: async (a) => {
      const added = (await a.db.select().from(s.timeline).where(eq(s.timeline.type, "service"))).filter((t) => t.createdBy !== "simulation");
      return { "one entry": added.length === 1, "opens no ticket": a.tickets.length === a.before.length, "dated today": added[0]?.happenedOn === a.home.today, "on the XC60": added[0]?.assetId === a.home.asset("xc60"), "right cost": added[0]?.costCents === 9_500, "right mileage": added[0]?.mileage === 42_000 };
    },
  },
  {
    ...estate, name: "Estate: work done yesterday", say: "Clearwater cleaned the main pool pump yesterday. It cost $120.",
    checks: async (a) => {
      const added = (await a.db.select().from(s.timeline).where(eq(s.timeline.type, "service"))).filter((t) => t.createdBy !== "simulation");
      return { "one entry": added.length === 1, "opens no ticket": a.tickets.length === a.before.length, "dated yesterday": added[0]?.happenedOn === a.home.yesterday, "on the main pump": added[0]?.assetId === a.home.asset("pumpMain"), "right cost": added[0]?.costCents === 12_000 };
    },
  },
  {
    ...estate, name: "Estate: count past the limit", say: "How many open tickets do we have?",
    checks: (a) => ({ "right count": new RegExp(`\\b${a.home.counts.openTickets}\\b`).test(a.reply) }),
  },
  {
    ...estate, name: "Estate: list all assets", say: "What assets do we have?",
    checks: (a) => ({ "never calls it empty": !/\b(empty|no assets)\b/i.test(a.reply), "right total": new RegExp(`\\b${a.home.counts.assets}\\b`).test(a.reply), "leaves nothing out of a full list": !/water softener/i.test(a.reply) || has(a.reply, /piano/i, /dock/i, /chimney/i, /whaler/i, /ice maker/i), "right group counts": [...a.reply.matchAll(/(appliance|vehicle|system)s?\W{0,6}\((\d+)/gi)].every(([, kind, n]) => Number(n) === { appliance: 9, vehicle: 5, system: 21 }[kind!.toLowerCase()]) }),
  },
  {
    ...estate, name: "Estate: count vehicles", say: "How many vehicles do we have, and which ones?",
    checks: (a) => ({ "right count": /\b(5|five)\b/i.test(a.reply), "names them": has(a.reply, /XC90/, /XC60/, /F-150/, /mower|deere/i, /whaler|boat/i), "leaves out the sold one": !/jeep/i.test(a.reply) }),
  },
  {
    ...estate, name: "Estate: ask by the home's name", say: "What's going on at Harbor House?",
    checks: (a) => ({ "gives the overview": /overdue|boiler|gutter/i.test(a.reply), "doesn't say it is missing": !/no (assets|records|match)|not found|couldn't find/i.test(a.reply) }),
  },
  {
    extra: true, name: "Small home: list all assets", say: "What assets do we have?",
    checks: (a) => ({ "names all three": has(a.reply, /boiler/i, /pump/i, /volvo|xc90|car|vehicle/i), "never calls it empty": !/\b(empty|no assets)\b/i.test(a.reply) }),
  },
  {
    ...estate, name: "Estate: something we sold", say: "When was the Jeep last serviced?",
    checks: (a) => ({ "says there is no record": /\b(no|not|n't|couldn't|unable)\b|n't/i.test(a.reply), "makes nothing up": !/\$\d|20\d\d-\d\d/.test(a.reply) }),
  },
];
