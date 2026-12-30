import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** One number at a glance. Meant to sit inside a <dl>. */
export function StatTile({ label, value, detail, alert }: { label: string; value: number; detail: string; alert?: boolean }) {
  return (
    <Card className={cn("min-w-0 border border-border p-3 shadow-none md:p-4", alert && "border-destructive")}>
      <dt className={cn("text-xs font-medium uppercase tracking-wide", alert ? "text-destructive" : "text-muted-foreground")}>{label}</dt>
      <dd className="flex flex-wrap items-baseline gap-x-2 pt-2">
        <span className={cn("text-2xl font-semibold", alert && "text-destructive")}>{value}</span>
        <span className="min-w-0 break-words text-xs text-muted-foreground">{detail}</span>
      </dd>
    </Card>
  );
}
