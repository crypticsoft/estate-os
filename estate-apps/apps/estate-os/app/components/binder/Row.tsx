// One item as a card in a list, with the few facts that tell it apart and what it needs.
import type { ReactNode } from "react";
import { Link } from "react-router";

import { Badge } from "@/components/ui/badge";
import { date, due, miles } from "@/lib/binder";
import type { BookSummary } from "@/lib/household";
import { cn } from "@/lib/utils";

export const facts = (v: BookSummary) => [
  [v.make, v.model].filter(Boolean).join(" "), v.year, v.zone,
  v.vin && `VIN ${v.vin}`, v.mileage !== null && miles(v.mileage, v.meter),
  v.meter === "hours" && v.plate && `Registration ${v.plate}`,
  v.serialNumber && `Serial ${v.serialNumber}`, v.installedOn && `${v.type === "vehicle" ? "Bought" : "Installed"} ${date(v.installedOn, v.installedOnPrecision)}`,
].filter(Boolean).join(" · ");

export const ALARM = "border-destructive/50 text-destructive";
export const AMBER = "border-amber-600/50 text-amber-700 dark:text-amber-400";

export function Flags({ record: v }: { record: BookSummary }) {
  return (
    <>
      {v.flag ? <Badge variant="outline" className={ALARM}>{v.flag === "urgent" ? "Urgent" : "Expired"}</Badge> : null}
      {v.next?.status === "overdue" ? <Badge variant="outline" className={ALARM}>Overdue</Badge> : v.next?.status === "soon" ? <Badge variant="outline" className={AMBER}>Due soon</Badge> : null}
    </>
  );
}

export function Row({ record: v, history, action, className, children }: { record: BookSummary; history?: boolean; action?: ReactNode; className?: string; children?: ReactNode }) {
  const to = `/binder/${encodeURIComponent(v.id)}`;
  return (
    <li className={cn("flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3", className)}>
      <Link to={to} className="min-w-0 flex-1 basis-56 rounded-md hover:underline">
        <span className="flex flex-wrap items-center gap-2"><span className="break-words font-medium">{v.name}</span><Flags record={v} /></span>
        <span className="block break-words text-sm text-muted-foreground">{facts(v) || "No details yet"}</span>
        {v.next && v.next.status !== "later" ? <span className="block break-words text-sm">{v.next.title}, {due(v.next)}</span> : null}
        {children}
      </Link>
      <div className="flex flex-wrap gap-2">
        {action}
        {history ? <Link to={`${to}#history`} aria-label={`${v.name} history`} className="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm hover:bg-accent">History</Link> : null}
        <Link to={to} aria-label={`Open ${v.name}`} className="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm hover:bg-accent">Open</Link>
      </div>
    </li>
  );
}
