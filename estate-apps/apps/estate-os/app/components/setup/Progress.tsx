import { answeredText } from "@/lib/setup";

export function Progress({ done, total }: { done: number; total: number }) {
  return (
    <div>
      <div role="progressbar" aria-label="Setup" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-valuetext={answeredText({ done, total })} className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-orange-500" style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <p className="pt-1 text-sm text-muted-foreground">{answeredText({ done, total })}</p>
    </div>
  );
}
