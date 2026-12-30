// One visit's details, and the form that books or moves one. Times are typed as the household's clock
// shows them and are sent as typed, so this browser's own time zone never matters.
import { useState } from "react";

import { field, Panel, Pick, useSave, type Saved } from "@/components/form";
import { Button } from "@/components/ui/button";
import { clock, showDay } from "@/lib/dates";
import { useHousehold, type Bookable, type Visit, type VisitCheck } from "@/lib/household";

/** What the form starts with: a visit to move, a ticket that is due, or just a day. */
export type Start = { date: string; visit?: Visit; ticketId?: string };

export const when = (visit: Visit) => {
  const start = visit.pieces[0]!, end = visit.pieces[visit.pieces.length - 1]!;
  return `${showDay(start.date, { weekday: "long", month: "long", day: "numeric" })}, ${clock(start.from)} to ${clock(end.to)}`;
};

const LENGTHS = [30, 60, 90, 120, 180, 240, 480];
const long = (minutes: number) => (minutes < 60 ? `${minutes} minutes` : `${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`);

export function VisitDetails({ visit, canBook, onMove, onSaved, onClose }: { visit: Visit; canBook: boolean; onMove: () => void; onSaved: Saved; onClose: () => void }) {
  const [asking, setAsking] = useState(false);
  const { busy, problem, save } = useSave(onSaved);
  return (
    <Panel title={visit.title}>
      <p>{when(visit)}{visit.done ? " (done)" : ""}</p>
      <p className="text-sm text-muted-foreground">{[visit.vendor ?? "No vendor yet", visit.asset].filter(Boolean).join(" · ")}</p>
      {asking ? <p className="pt-3">Cancel this visit? Its ticket stays open.{visit.vendor ? " The vendor won't be told." : ""}</p> : null}
      {problem ? <p role="alert" className="pt-3 text-destructive">{problem}</p> : null}
      <div className="flex flex-wrap gap-2 pt-3">
        {asking ? (
          <>
            <Button size="sm" variant="destructive" disabled={busy} onClick={() => void save("cancel_visit", { ticketId: visit.id })}>Cancel the visit</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setAsking(false)}>Keep it</Button>
          </>
        ) : (
          <>
            {canBook && !visit.done ? <><Button size="sm" onClick={onMove}>Move</Button><Button size="sm" variant="outline" onClick={() => setAsking(true)}>Cancel visit</Button></> : null}
            <Button size="sm" variant="outline" onClick={onClose}>Close</Button>
          </>
        )}
      </div>
    </Panel>
  );
}

export function VisitForm({ start, today, onSaved, onClose }: { start: Start; today: string; onSaved: Saved; onClose: () => void }) {
  const { visit } = start;
  const first = visit?.pieces[0];
  const was = first ? `${String(Math.floor(first.from / 60)).padStart(2, "0")}:${String(first.from % 60).padStart(2, "0")}` : "";
  const length = visit ? visit.pieces.reduce((sum, p) => sum + p.to - p.from, 0) : 60;
  const [ticketId, setTicketId] = useState(visit?.id ?? start.ticketId ?? "");
  const [title, setTitle] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [assetId, setAssetId] = useState("");
  const [date, setDate] = useState(start.date < today ? today : start.date);
  const [startTime, setStartTime] = useState(was);
  const [durationMinutes, setDuration] = useState(length);
  const { data: lists, error } = useHousehold<Bookable>("view_bookable", {}, !visit);
  const time = { date, startTime, durationMinutes };
  const check = useHousehold<VisitCheck>("check_visit", { ...time, ticketId: visit?.id }, Boolean(date && startTime));
  const { busy, problem, save } = useSave(onSaved);

  const isNew = !visit && !ticketId;
  const same = Boolean(visit) && first?.date === date && startTime === was && durationMinutes === length;
  const ready = Boolean(date && startTime && (!isNew || title.trim()) && check.data && !check.data.problem && !same);
  const wrong = problem || check.data?.problem || check.error?.message || error?.message;

  return (
    <Panel title={visit ? `Move "${visit.title}"` : "Add a visit"}>
      {visit ? <p className="text-sm text-muted-foreground">Now {when(visit)}</p> : null}
      <form
        className="grid gap-3 pt-3 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) void save("save_visit", { ...time, ...(isNew ? { title, vendorId: vendorId || undefined, assetId: assetId || undefined } : { ticketId }) }, date);
        }}
      >
        {visit ? null : (
          <label className="sm:col-span-3">What it is for
            <select className={field} value={ticketId} onChange={(e) => setTicketId(e.target.value)}>
              <option value="">Something new</option>
              {lists?.tickets.map((t) => <option key={t.id} value={t.id}>{t.title}{t.dueOn ? `, due ${showDay(t.dueOn, { month: "short", day: "numeric" })}` : ""}</option>)}
            </select>
          </label>
        )}
        {isNew ? (
          <>
            <label className="sm:col-span-3">Title<input className={field} value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} /></label>
            <Pick label="Vendor (optional)" value={vendorId} onChange={setVendorId} items={lists?.vendors} />
            <Pick label="Asset (optional)" value={assetId} onChange={setAssetId} items={lists?.assets} />
            <span className="hidden sm:block" />
          </>
        ) : null}
        <label>Date<input type="date" className={field} value={date} min={today} onChange={(e) => setDate(e.target.value)} /></label>
        <label>Start<input type="time" className={field} value={startTime} onChange={(e) => setStartTime(e.target.value)} /></label>
        <label>Length
          <select className={field} value={durationMinutes} onChange={(e) => setDuration(Number(e.target.value))}>
            {[...new Set([...LENGTHS, length])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{long(m)}</option>)}
          </select>
        </label>
        <div aria-live="polite" className="sm:col-span-3">
          {wrong ? <p className="text-destructive">{wrong}</p> : check.data?.warnings.map((w) => <p key={w}>{w}</p>)}
        </div>
        <div className="flex gap-2 sm:col-span-3">
          <Button type="submit" size="sm" disabled={!ready || busy}>{visit ? "Move visit" : "Book visit"}</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onClose}>Close</Button>
        </div>
      </form>
    </Panel>
  );
}
