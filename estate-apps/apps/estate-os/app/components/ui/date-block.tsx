import { showDay } from "@/lib/dates";
import { cn } from "@/lib/utils";

/** A calendar-page date. Hidden from screen readers, so say the date in the text beside it. */
export function DateBlock({ day, today }: { day: string; today?: boolean }) {
  return (
    <div aria-hidden className="w-14 shrink-0 rounded-md border border-border bg-muted py-1.5 text-center">
      <span className={cn("block text-xs font-semibold uppercase", today ? "text-destructive" : "text-muted-foreground")}>{showDay(day, { weekday: "short" })}</span>
      <span className="block text-sm font-semibold leading-tight">{showDay(day, { month: "short", day: "numeric" })}</span>
    </div>
  );
}
