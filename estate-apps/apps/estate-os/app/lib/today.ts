// The one-line check-in at the top of the Today page.
import type { TodayView } from "@/lib/household";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

export function summary(day: TodayView) {
  const visits = day.visits.filter((v) => v.pieces.some((p) => p.date === day.today)).length;
  const late = day.care.filter((c) => c.status === "overdue").length;
  const services = (day.services ?? []).filter((s) => s.nextDue < day.today).length;
  const overdue = [services && count(services, "company service"), day.jobs.overdue && count(day.jobs.overdue, "job"), late && count(late, "care routine")].filter((x): x is string => Boolean(x));
  const { drafts, emails, unsure } = day.waiting;
  const waiting = [drafts && count(drafts, "draft"), emails && count(emails, "vendor email"), unsure && `${count(unsure, "email")} that may not have been sent`].filter((x): x is string => Boolean(x));
  return [
    visits ? `${count(visits, "visit")} today.` : "No visits today.",
    overdue.length ? `Overdue: ${list(overdue)}.` : "Nothing is overdue.",
    waiting.length ? `Waiting for you: ${list(waiting)}.` : "Nothing is waiting for you.",
  ].join(" ");
}

export type Tile = { label: string; value: number; detail: string; alert: boolean };

/** The four numbers under the date. Each says only what the records it was given can show. */
export function tiles(day: TodayView): Tile[] {
  const visits = day.visits.filter((v) => v.pieces.some((p) => p.date === day.today));
  const { jobs, waiting, ending } = day;
  const late = day.care.filter((c) => c.status === "overdue").length;
  // The list is the oldest few jobs, so it holds every overdue one only when there are that few.
  const listed = jobs.list.filter((j) => j.dueOn !== null && j.dueOn < day.today);
  const by = (priority: string) => listed.filter((j) => j.priority === priority).length;
  const priorities = listed.length === jobs.overdue ? [by("urgent") && `${by("urgent")} urgent`, by("high") && `${by("high")} high`] : [];
  const overdue = [...priorities, late && `plus ${count(late, "care routine")}`].filter(Boolean).join(" · ");
  const messages = [waiting.drafts && count(waiting.drafts, "draft"), waiting.emails && `${waiting.emails} vendor`, waiting.unsure && `${waiting.unsure} maybe unsent`].filter(Boolean).join(" · ");
  const ended = ending.filter((e) => e.ended).length;
  const first = ending.find((e) => e.ended) ?? ending[0];
  return [
    { label: "Visits today", value: visits.length, detail: visits[0]?.title ?? "None booked", alert: false },
    { label: "Overdue jobs", value: jobs.overdue, detail: overdue || (jobs.overdue ? "Past their due date" : "No jobs are late"), alert: jobs.overdue > 0 },
    { label: "Waiting for you", value: waiting.drafts + waiting.emails + waiting.unsure, detail: messages || "Nothing to sort", alert: false },
    { label: "Ended or ending", value: ending.length, detail: first ? `${first.title}${first.ended ? " has ended" : ""}${ending.length > 1 ? ` · ${ending.length - 1} more` : ""}` : "Nothing coming up", alert: ended > 0 },
  ];
}
