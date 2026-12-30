// What every binder page shares: the heading, search, adding, and the category tabs.
import { IconCar, IconHome, IconLayoutGrid, IconPlus, IconSearch, IconSettings, IconStack2, IconWashMachine } from "@tabler/icons-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { Row } from "@/components/binder/Row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { searchBinder, TYPES } from "@/lib/binder";
import { useHousehold, type BindersView, type BookType } from "@/lib/household";
import { cn } from "@/lib/utils";

const ICONS = { vehicle: IconCar, appliance: IconWashMachine, system: IconSettings, area: IconHome, other: IconStack2 };

export function Shell({ tab, children }: { tab?: BookType | undefined; children: ReactNode }) {
  const { data } = useHousehold<BindersView>("view_binders");
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();
  // Kept in the address, so Back returns to the results. Typing replaces it instead of adding a step per letter.
  const search = (q: string) => setParams((was) => { const next = new URLSearchParams(was); if (q) next.set("q", q); else next.delete("q"); return next; }, { replace: true });
  return (
    <div>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-2.5 md:min-h-14 md:px-5">
        <div className="me-auto flex min-w-0 flex-1 basis-48 items-baseline gap-2">
          <h1 className="text-lg font-semibold">Binder</h1>
          <span className="text-muted-foreground" aria-hidden>/</span>
          <p className="truncate text-sm text-muted-foreground" title={data ? `${data.home} assets, maintenance schedules, warranties and templates` : undefined}>{data ? `${data.home} assets, maintenance schedules, warranties and templates` : "Assets, maintenance schedules and warranties"}</p>
        </div>
        {data?.canEdit ? <Button size="sm" onClick={() => setAdding(true)}><IconPlus className="size-4" aria-hidden />Add item</Button> : null}
        <div className="relative w-full sm:w-64" role="search">
          <IconSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" aria-label="Search the binder" placeholder="Search items and categories" className="h-9 ps-9" value={query} onChange={(e) => search(e.target.value)} />
        </div>
      </header>
      <nav aria-label="Categories" className="flex overflow-x-auto border-b border-border px-2 md:px-3">
        <Tab to="/binder" on={!tab && !query}><IconLayoutGrid className="me-1.5 size-4" aria-hidden />Overview</Tab>
        {TYPES.map(([type, name]) => {
          const Icon = ICONS[type], on = tab === type && !query;
          return <Tab key={type} to={`/binder?tab=${type}`} on={on}><Icon className="me-1.5 size-4" aria-hidden />{name}{data ? <Badge variant="secondary" className={cn("ms-1.5", on && "bg-orange-500/15 text-orange-700 dark:text-orange-400")}>{data.records.filter((r) => r.type === type).length}</Badge> : null}</Tab>;
        })}
      </nav>
      <div className="mx-auto max-w-6xl p-4 md:p-5">{query && data ? <Results query={query} data={data} /> : children}</div>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add an item to the binder</DialogTitle>
            <DialogDescription>Pick what it is. Each one asks for its own details, and blanks are fine.</DialogDescription>
          </DialogHeader>
          {TYPES.map(([type, name]) => (
            <section key={type}>
              <h3 className="pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{name}</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {data?.templates.filter((t) => t.type === type).map((t) => <TemplateCard key={t.key} template={t} onPick={() => { setAdding(false); navigate(`/binder?tab=${type}&add=${t.key}`); }} />)}
                {type === "appliance" ? (
                  <button type="button" onClick={() => { setAdding(false); navigate("/binder?tab=appliance&add=appliances"); }} className="rounded-lg border border-border bg-card p-3 text-start hover:border-foreground/40 hover:bg-accent">
                    <span className="block font-medium">Several appliances</span>
                    <span className="block text-sm text-muted-foreground">Tick what you have and save once</span>
                  </button>
                ) : null}
              </div>
            </section>
          ))}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function TemplateCard({ template: t, onPick }: { template: BindersView["templates"][number]; onPick: () => void }) {
  const asks = t.fields.length ? t.fields.map((f) => f.label) : t.routines.map((r) => r.title);
  return (
    <button type="button" onClick={onPick} className="rounded-lg border border-border bg-card p-3 text-start hover:border-foreground/40 hover:bg-accent">
      <span className="block font-medium">{t.name}</span>
      <span className="block text-sm text-muted-foreground">{asks.slice(0, 3).join(", ") || "Make, model and company"}</span>
    </button>
  );
}

export function Tab({ to, on, children }: { to: string; on: boolean; children: ReactNode }) {
  const here = useRef<HTMLAnchorElement>(null);
  // On a phone the tabs run past the edge, so bring the chosen one into view.
  useEffect(() => { if (on) here.current?.scrollIntoView({ block: "nearest", inline: "center" }); }, [on]);
  return <Link ref={here} to={to} aria-current={on ? "page" : undefined} className={cn("inline-flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 px-2.5 text-sm", on ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>{children}</Link>;
}

function Results({ query, data }: { query: string; data: BindersView }) {
  const { categories, items } = searchBinder(query, data.records, data.templates);
  const jump = "inline-flex min-h-9 items-center text-sm underline";
  return (
    <div className="space-y-6">
      <p role="status" className="text-sm text-muted-foreground">{categories.length + items.length ? `${items.length} ${items.length === 1 ? "item" : "items"} and ${categories.length} ${categories.length === 1 ? "category" : "categories"} for "${query}"` : `Nothing in the binder matches "${query}".`}</p>
      {categories.length ? (
        <ul className="space-y-2">
          {categories.map(([type, name]) => (
            <li key={type} className="flex flex-wrap items-center gap-x-4 rounded-lg border border-border bg-card px-4 py-2">
              <Link to={`/binder?tab=${type}`} className="me-auto inline-flex min-h-9 items-center font-medium">{name}</Link>
              <Link to={`/binder?tab=${type}&part=history`} className={jump} aria-label={`${name} history`}>History</Link>
              <Link to={`/binder?tab=${type}&part=warranties`} className={jump} aria-label={`${name} warranties and papers`}>Warranties</Link>
            </li>
          ))}
        </ul>
      ) : null}
      {items.length ? <ul className="space-y-2">{items.map((r) => <Row key={r.id} record={r} history />)}</ul> : null}
    </div>
  );
}
