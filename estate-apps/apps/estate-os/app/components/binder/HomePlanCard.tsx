// The home warranty, with the way to reach them first.
import { useState } from "react";

import { Files } from "@/components/binder/Files";
import { useSave, type Saved } from "@/components/form";
import { Button } from "@/components/ui/button";
import { date, money } from "@/lib/binder";
import type { HomePlan } from "@/lib/household";

export function HomePlanCard({ plan: p, count, onEdit, onSaved }: { plan: HomePlan; count?: number; onEdit?: () => void; onSaved?: Saved }) {
  const [asking, setAsking] = useState(false);
  const { busy, problem, save } = useSave((said) => onSaved?.(said));
  const facts = [p.policyNumber && `Policy ${p.policyNumber}`, p.claimFeeCents !== undefined && `${money(p.claimFeeCents)} for each claim`, p.expiresOn && `${p.ended ? "Ended" : "Ends"} ${date(p.expiresOn, p.expiresOnPrecision)}`, count !== undefined && `Covers ${count} ${count === 1 ? "item" : "items"}`].filter(Boolean);
  return (
    <section aria-label="Home warranty" className="rounded-lg border border-border p-4">
      <h2 className="break-words font-semibold">Home warranty: {p.title}{p.ended ? <span className="ms-2 text-sm text-destructive">Ended</span> : null}</h2>
      <p className="break-words">{[p.company, p.person].filter(Boolean).join(", ")}</p>
      {p.phone || p.email ? (
        <p className="flex flex-wrap gap-x-4 break-words">
          {p.phone ? <a className="inline-flex min-h-9 items-center underline" href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>{p.phone}</a> : null}
          {p.email ? <a className="inline-flex min-h-9 items-center underline" href={`mailto:${p.email}`}>{p.email}</a> : null}
        </p>
      ) : null}
      <p className="break-words text-sm text-muted-foreground">{facts.join(" · ")}</p>
      {p.covers ? <p className="whitespace-pre-wrap break-words pt-2 text-sm">{p.covers}</p> : null}
      <Files recordType="plan" recordId={p.id} of={p.title} />
      {onEdit ? (
        <div className="flex flex-wrap items-center gap-2 pt-3">
          {asking ? (
            <>
              <span className="text-sm">Remove this home warranty?</span>
              <Button size="sm" variant="destructive" disabled={busy} onClick={() => void save("remove_home_plan", { planId: p.id })}>Remove</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setAsking(false)}>Keep it</Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="outline" onClick={onEdit}>Edit</Button>
              <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>Remove</Button>
            </>
          )}
          {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
