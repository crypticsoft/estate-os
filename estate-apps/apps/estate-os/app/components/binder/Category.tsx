// One category of the binder: its items at a glance, everything done to them, and what is under warranty.
import { IconChevronRight } from "@tabler/icons-react";
import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";

import { MoveRoof } from "@/components/binder/Move";
import { Row as ItemRow } from "@/components/binder/Row";
import { Tab, TemplateCard } from "@/components/binder/Shell";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { date, ends, grouped, miles, misfiled, money, waterFacts } from "@/lib/binder";
import { useHousehold, type BookSummary, type BookType, type CategoryView, type HomePlan, type Template } from "@/lib/household";

export type CategoryPart = "items" | "history" | "warranties";
const PARTS: [CategoryPart, string][] = [["items", "Items"], ["history", "History"], ["warranties", "Warranties and papers"]];

export function Category({ type, part, records, templates, homePlans, canEdit }: { type: BookType; part: CategoryPart; records: BookSummary[]; templates: Template[]; homePlans: HomePlan[]; canEdit: boolean }) {
  const [entries, setEntries] = useState(50);
  const { data, error } = useHousehold<CategoryView>("view_category", { type, entries });
  const navigate = useNavigate();
  const planOf = (r: BookSummary) => homePlans.find((p) => p.id === r.homePlanId && !p.ended);
  const covered = records.filter(planOf), roofs = misfiled(records);
  // With nothing here yet, offer what can be added.
  if (!records.length) {
    return (
      <section>
        <h2 className="font-semibold">Nothing here yet</h2>
        <p className="pb-3 text-sm text-muted-foreground">{canEdit ? "Start with any of these." : "The house manager can add items here."}</p>
        {canEdit ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{templates.filter((t) => t.type === type).map((t) => <TemplateCard key={t.key} template={t} onPick={() => navigate(`/binder?tab=${type}&add=${t.key}`)} />)}</div> : null}
      </section>
    );
  }
  const item = (r: BookSummary) => {
    const last = data?.last.find((l) => l.assetId === r.id), plan = planOf(r);
    const warranty = data?.papers.filter((p) => p.assetId === r.id && p.type === "warranty" && !p.ended) ?? [];
    const cover = [...warranty.map((w) => `${w.title} (${w.expiresOn || w.expiresMiles ? `ends ${ends(w)}` : "lifetime"})`), plan && plan.title].filter(Boolean);
    return (
      <ItemRow key={r.id} record={r} action={canEdit && roofs.includes(r) ? <MoveRoof id={r.id} name={r.name} /> : null}>
        {last ? <Small>Last: {last.note}, {date(last.happenedOn, last.happenedOnPrecision)}</Small> : null}
        {cover.length ? <Small>Under warranty: {cover.join(", ")}</Small> : null}
        {r.missing.length ? <Small>{r.missing.length} {r.missing.length === 1 ? "detail" : "details"} to fill in</Small> : null}
      </ItemRow>
    );
  };
  return (
    <>
      <nav aria-label="Views" className="flex overflow-x-auto pb-4">{PARTS.map(([key, name]) => <Tab key={key} to={`/binder?tab=${type}${key === "items" ? "" : `&part=${key}`}`} on={part === key}>{name}</Tab>)}</nav>
      {error ? <p role="alert" className="pb-4 text-destructive">{error.message}</p> : null}
      {part === "items" ? (
        <div className="space-y-4">
          {grouped(type, records).map(([name, list]) => (
            <Collapsible key={name} defaultOpen className="rounded-xl border border-border">
              <CollapsibleTrigger className="group flex min-h-11 w-full items-center gap-2 px-4 text-start">
                <IconChevronRight className="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-90" aria-hidden />
                <span className="font-medium">{name || "Items"}</span><Badge variant="secondary">{list.length}</Badge>
              </CollapsibleTrigger>
              <CollapsibleContent>
                {name === "Water & plumbing" ? <p className="px-4 pb-2 text-sm text-muted-foreground">Water pressure and TDS checks are under <Link to="/binder?tab=area" className="text-foreground underline">House & Yard</Link>.</p> : null}
                <ul className="space-y-2 px-2 pb-2">{list.map(item)}</ul>
              </CollapsibleContent>
            </Collapsible>
          ))}
        </div>
      ) : null}
      {part !== "items" && !data && !error ? <p className="text-muted-foreground">Opening…</p> : null}
      {part === "history" && data ? (
        <>
          <p className="pb-4 text-muted-foreground">{money(data.spentThisYearCents)} recorded this year, {money(data.spentCents)} in all</p>
          {data.log.length ? (
            <ul className="divide-y divide-border border-y border-border">
              {data.log.map((e) => <Row key={e.id} assetId={e.assetId} item={e.item} title={e.note} facts={[date(e.happenedOn, e.happenedOnPrecision), e.mileage !== null && miles(e.mileage, e.unit), ...waterFacts(e), e.vendor, e.costCents !== null && money(e.costCents)]} />)}
            </ul>
          ) : <p className="text-muted-foreground">Nothing logged yet.</p>}
          {data.total > data.log.length ? <div className="flex flex-wrap items-center gap-3 pt-4"><Button size="sm" variant="outline" onClick={() => setEntries((n) => Math.min(5000, n + 100))}>Show more</Button><span className="text-sm text-muted-foreground">Showing the latest {data.log.length} of {data.total}</span></div> : null}
        </>
      ) : null}
      {part === "warranties" && data ? (
        <>
          {covered.length ? <p className="pb-4">Covered by {[...new Set(covered.map((r) => planOf(r)!.title))].join(", ")}: {covered.map((r) => r.name).join(", ")}</p> : null}
          {data.papers.length ? (
            <ul className="divide-y divide-border border-y border-border">
              {data.papers.map((p) => <Row key={p.id} assetId={p.assetId} item={p.item} title={p.title} ended={p.ended} facts={[p.expiresOn || p.expiresMiles ? `${p.ended ? "Ended" : "Ends"} ${ends(p)}` : "Lifetime", p.covers, p.vendor]} />)}
            </ul>
          ) : <p className="text-muted-foreground">No warranties or papers saved for these.</p>}
        </>
      ) : null}
    </>
  );
}

const Small = ({ children }: { children: ReactNode }) => <span className="block break-words text-sm text-muted-foreground">{children}</span>;

function Row({ assetId, item, title, ended, facts }: { assetId: string; item: string; title: string; ended?: boolean; facts: (string | null | false | undefined)[] }) {
  return (
    <li className="py-3">
      <p className="break-words font-medium">{title}{ended ? <span className="ms-2 text-sm text-muted-foreground">Ended</span> : null}</p>
      <p className="break-words text-sm text-muted-foreground"><Link to={`/binder/${encodeURIComponent(assetId)}`} className="text-foreground underline">{item}</Link>{facts.filter(Boolean).map((f) => ` · ${f}`).join("")}</p>
    </li>
  );
}
