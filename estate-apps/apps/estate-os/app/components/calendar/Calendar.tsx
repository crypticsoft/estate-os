// The household's week: visits, times that are taken, and what falls due. The manager can add, move and
// cancel visits here. The household records check every change, as they do for the Chief of Staff.
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";

import { VisitDetails, VisitForm, when, type Start } from "@/components/calendar/VisitPanel";
import { Button } from "@/components/ui/button";
import { addDays, clock, showDay, weekOf } from "@/lib/dates";
import { useHousehold, type CalendarView, type Due } from "@/lib/household";
import { sideBySide } from "@/lib/overlap";
import { cn } from "@/lib/utils";

const HOUR = 48;
const FEW = 2;

export default function Calendar() {
  const [chosen, setChosen] = useState<string>();
  // Only a first guess, made after the page opens. The household's own date replaces it.
  const [guess, setGuess] = useState<string>();
  useEffect(() => setGuess(new Date().toLocaleDateString("en-CA")), []);
  const now = useHousehold<CalendarView>("view_calendar", { from: guess, to: guess }, Boolean(guess)).data?.now;
  const today = now?.slice(0, 10) ?? guess;
  const days = weekOf(chosen ?? today ?? "2026-01-01");
  const { data, error, isPending } = useHousehold<CalendarView>("view_calendar", { from: days[0], to: days[6] }, Boolean(today));
  const [open, setOpen] = useState<string>();
  const [start, setStart] = useState<Start>();
  const [note, setNote] = useState("");
  const client = useQueryClient();

  const show = (id: string) => { setStart(undefined); setNote(""); setOpen(id); };
  const book = (from: Start) => { setOpen(undefined); setNote(""); setStart(from); };
  const saved = (said: string, date?: string) => {
    setStart(undefined);
    setOpen(undefined);
    setNote(said);
    if (date) setChosen(date);
    void client.invalidateQueries({ queryKey: ["household"] });
  };

  // Other pages ask for the booking form here: "?book=new", or "?book=" and a ticket.
  const [params, setParams] = useSearchParams();
  const wanted = params.get("book");
  const canBook = Boolean(data?.canBook);
  useEffect(() => {
    if (!wanted || !canBook || !today) return;
    setChosen(undefined);
    book({ date: today, ...(wanted === "new" ? {} : { ticketId: wanted }) });
    setParams({}, { replace: true });
  }, [wanted, canBook, today]);

  const first = days[0]!, last = days[6]!;
  const monthDay = (day: string) => showDay(day, { month: "short", day: "numeric" });
  const title = `${monthDay(first)} – ${first.slice(0, 7) === last.slice(0, 7) ? Number(last.slice(8)) : monthDay(last)}, ${last.slice(0, 4)}`;
  const shown = data?.visits.find((v) => v.id === open);

  return (
    <div className="flex min-h-full flex-col p-4 md:p-6">
      <header className="flex flex-wrap items-center gap-2 pb-4">
        <h1 className="me-auto text-lg font-semibold">{today ? title : "Calendar"}</h1>
        <div className="flex gap-2">
        {data?.canBook ? <Button size="sm" onClick={() => book({ date: days.includes(today!) ? today! : first })}>Add visit</Button> : null}
        <Button variant="outline" size="sm" onClick={() => setChosen(undefined)}>Today</Button>
        <Button variant="outline" size="sm" aria-label="Previous week" onClick={() => setChosen(addDays(first, -7))}><IconChevronLeft className="size-4" /></Button>
        <Button variant="outline" size="sm" aria-label="Next week" onClick={() => setChosen(addDays(first, 7))}><IconChevronRight className="size-4" /></Button>
        </div>
      </header>

      {error ? <p role="alert" className="pb-4 text-destructive">{error.message}</p> : null}
      {isPending && !error ? <p className="text-muted-foreground">Opening the calendar…</p> : null}
      <div aria-live="polite">{note ? <p className="pb-4">{note}</p> : null}</div>
      {start && today ? <VisitForm key={JSON.stringify(start)} start={start} today={today} onSaved={saved} onClose={() => setStart(undefined)} /> : null}
      {shown ? <VisitDetails key={shown.id} visit={shown} canBook={Boolean(data?.canBook)} onMove={() => book({ visit: shown, date: shown.pieces[0]!.date })} onSaved={saved} onClose={() => setOpen(undefined)} /> : null}
      {data ? (
        <>
          <Grid days={days} data={data} today={today!} onOpen={show} onBook={data.canBook ? book : undefined} />
          <Agenda days={days} data={data} today={today!} onOpen={show} onBook={data.canBook ? book : undefined} />
          <p className="pt-4 text-sm text-muted-foreground">Times are on the household's clock ({data.timeZone.replace(/_/g, " ")}).</p>
        </>
      ) : null}
    </div>
  );
}

type Shown = { days: string[]; data: CalendarView; today: string; onOpen: (id: string) => void; onBook?: ((from: Start) => void) | undefined };

const onDay = (data: CalendarView, day: string) => ({
  visits: data.visits.flatMap((v) => v.pieces.filter((p) => p.date === day).map((p) => ({ ...p, id: v.id, visit: v }))),
  busy: data.busy.flatMap((b) => b.pieces.filter((p) => p.date === day).map((p) => ({ ...p, id: b.id }))),
  due: data.due.filter((d) => d.date === day),
});

function Grid({ days, data, today, onOpen, onBook }: Shown) {
  const pieces = data.visits.flatMap((v) => v.pieces);
  // Working hours, stretched when a visit is earlier or later.
  const from = Math.floor(Math.min(8 * 60, ...pieces.map((p) => p.from)) / 60);
  const to = Math.ceil(Math.max(18 * 60, ...pieces.map((p) => p.to)) / 60);
  const hours = Array.from({ length: to - from }, (_, i) => from + i);
  const y = (minutes: number) => ((Math.min(Math.max(minutes, from * 60), to * 60) - from * 60) / 60) * HOUR;
  const nowMinutes = Number(data.now.slice(11, 13)) * 60 + Number(data.now.slice(14, 16));
  const columns = "grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]";
  return (
    <div className="hidden rounded-lg border border-border md:block">
      <div className={cn(columns, "border-b border-border")}>
        <span />
        {days.map((day) => (
          <div key={day} className="min-w-0 border-s border-border p-2">
            <h2 aria-current={day === today ? "date" : undefined} className={cn("text-sm", day === today ? "font-semibold" : "text-muted-foreground")}>
              {showDay(day, { weekday: "short" })} <span className={cn(day === today && "rounded-full bg-primary px-1.5 py-0.5 text-primary-foreground")}>{Number(day.slice(8))}</span>
            </h2>
            <DueList items={onDay(data, day).due} onBook={onBook} />
          </div>
        ))}
      </div>
      <div className={cn(columns, "relative")} style={{ height: hours.length * HOUR }}>
        <div className="relative" aria-hidden>
          {hours.slice(1).map((hour) => <span key={hour} className="absolute end-2 -translate-y-1/2 text-xs text-muted-foreground" style={{ top: y(hour * 60) }}>{clock(hour * 60)}</span>)}
        </div>
        {days.map((day) => {
          const { visits, busy } = onDay(data, day);
          const places = sideBySide(visits);
          return (
            <div key={day} className="relative min-w-0 border-s border-border">
              {hours.slice(1).map((hour) => <span key={hour} aria-hidden className="absolute inset-x-0 border-t border-border/50" style={{ top: y(hour * 60) }} />)}
              {busy.map((b) => y(b.to) > y(b.from) ? <div key={b.id} className="absolute inset-x-0 overflow-hidden bg-muted px-1.5 py-1 text-xs text-muted-foreground" style={{ top: y(b.from), height: y(b.to) - y(b.from) }}>Busy</div> : null)}
              {visits.map(({ id, visit, from: start, to: end }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onOpen(id)}
                  aria-label={`${visit.title}, ${when(visit)}`}
                  className={cn("absolute overflow-hidden rounded-md border border-background bg-primary px-1.5 py-1 text-start text-xs text-primary-foreground", visit.done && "opacity-60")}
                  style={{ top: y(start), height: Math.max(y(end) - y(start), HOUR / 2), left: `${places.get(id)!.left}%`, width: `${places.get(id)!.width}%` }}
                >
                  <span className="block truncate font-medium">{visit.title}</span>
                  <span className="block truncate">{clock(start)}</span>
                </button>
              ))}
              {day === today && nowMinutes > from * 60 && nowMinutes < to * 60 ? <span aria-hidden className="absolute inset-x-0 border-t-2 border-destructive" style={{ top: y(nowMinutes) }} /> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The same week as a list, for a phone. */
function Agenda({ days, data, today, onOpen, onBook }: Shown) {
  const full = days.map((day) => ({ day, ...onDay(data, day) })).filter((d) => d.visits.length || d.busy.length || d.due.length);
  if (!full.length) return <p className="md:hidden">Nothing this week.</p>;
  return (
    <div className="space-y-6 md:hidden">
      {full.map(({ day, visits, busy, due }) => (
        <section key={day}>
          <h2 className="font-semibold">{day === today ? "Today, " : ""}{showDay(day, { weekday: "long", month: "short", day: "numeric" })}</h2>
          {[...visits.map((v) => ({ ...v, busy: false as const })), ...busy.map((b) => ({ ...b, busy: true as const }))].sort((a, b) => a.from - b.from).map((x) =>
            x.busy ? (
              <p key={x.id} className="py-2 text-sm text-muted-foreground">{x.to - x.from === 1440 ? "Busy all day" : `${clock(x.from)} to ${clock(x.to)}: busy`}</p>
            ) : (
              <button key={x.id} type="button" onClick={() => onOpen(x.id)} className="my-2 block w-full rounded-md bg-primary p-3 text-start text-primary-foreground">
                <span className="block font-medium">{x.visit.title}</span>
                <span className="text-sm">{clock(x.from)} to {clock(x.to)}</span>
              </button>
            ),
          )}
          <DueList items={due} onBook={onBook} />
        </section>
      ))}
    </div>
  );
}

function DueList({ items, onBook }: { items: Due[]; onBook?: Shown["onBook"] | undefined }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  return (
    <ul className="pt-1 text-xs">
      {(all ? items : items.slice(0, FEW)).map((d) => (
        <li key={d.id} title={d.title} className={cn("py-0.5", !all && "truncate")}>{d.kind === "ticket" && onBook ? <button type="button" className="max-w-full truncate text-start underline" onClick={() => onBook({ ticketId: d.id, date: d.date })}>Due: {d.title}</button> : `${d.kind === "renewal" ? "Renews" : "Due"}: ${d.title}`}</li>
      ))}
      {items.length > FEW ? <li><button type="button" className="py-0.5 underline" onClick={() => setAll(!all)}>{all ? "Show fewer" : `${items.length - FEW} more`}</button></li> : null}
    </ul>
  );
}
