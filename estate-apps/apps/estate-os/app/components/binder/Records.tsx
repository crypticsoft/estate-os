// The binder's first page: an overview of everything, or one category.
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { Category, type CategoryPart } from "@/components/binder/Category";
import { HomePlanCard } from "@/components/binder/HomePlanCard";
import { MoveRoof, useMove } from "@/components/binder/Move";
import { AMBER, Row } from "@/components/binder/Row";
import { Shell } from "@/components/binder/Shell";
import { AppliancesForm } from "@/components/binder/Appliances";
import { HomePlanForm, RecordForm, VendorForm } from "@/components/binder/forms";
import type { Saved } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Files } from "@/components/binder/Files";
import { Services } from "@/components/binder/Services";
import { Card } from "@/components/ui/card";
import { misfiled, TYPES } from "@/lib/binder";
import { useHousehold, type BindersView, type Bookable, type BookSummary, type HomePlan, type Vendor } from "@/lib/household";
import { cn } from "@/lib/utils";

export const kind = (v: { year: number | null; make: string | null; model: string | null }) => [v.year, v.make, v.model].filter(Boolean).join(" ");

const needsAttention = (r: BookSummary) => Boolean(r.flag) || r.next?.status === "overdue" || r.next?.status === "soon";

export default function Records() {
  const { data, error, isPending } = useHousehold<BindersView>("view_binders");
  const vendors = useHousehold<Bookable>("view_bookable").data?.vendors;
  // Kept in the address, so Back and a reload return to the same tab.
  const [params] = useSearchParams();
  const tab = TYPES.find(([type]) => type === params.get("tab"))?.[0];
  const part = (["history", "warranties"] as const).find((p) => p === params.get("part")) ?? "items";
  const adding = data?.templates.find((t) => t.key === params.get("add"));
  const [plan, setPlan] = useState<{ plan?: HomePlan }>();
  const [vendor, setVendor] = useState<{ vendor?: Vendor }>();
  const [note, setNote] = useState("");
  const client = useQueryClient();
  const navigate = useNavigate();
  const done = () => { setPlan(undefined); setVendor(undefined); navigate(tab ? `/binder?tab=${tab}` : "/binder", { replace: true }); };
  const saved: Saved = (said) => { done(); setNote(said); void client.invalidateQueries({ queryKey: ["household"] }); };
  const close = { onSaved: saved, onClose: done };

  return (
    <Shell tab={tab}>
      {error ? <p role="alert" className="pb-4 text-destructive">{error.message}</p> : null}
      {isPending && !error ? <p className="text-muted-foreground">Opening the binder…</p> : null}
      <div aria-live="polite">{note ? <p className="pb-4">{note}</p> : null}</div>
      {data ? (
        <>
          {adding && data.canEdit ? <RecordForm key={`add-${adding.key}`} template={adding} first={adding.type} templates={data.templates} today={data.today} vendors={vendors ?? []} {...close} /> : null}
          {params.get("add") === "appliances" && data.canEdit ? <AppliancesForm data={data} {...close} /> : null}
          {tab === "appliance" && data.canEdit && !params.get("add") ? <Button asChild size="sm" variant="outline" className="mb-4"><Link to="/binder?tab=appliance&add=appliances">Add several at once</Link></Button> : null}
          {plan ? <HomePlanForm key={plan.plan?.id ?? "new"} plan={plan.plan} records={data.records} {...close} /> : null}
          {vendor && !tab ? <VendorForm key={vendor.vendor?.id ?? "new"} vendor={vendor.vendor} {...close} /> : null}
          {tab ? <Category key={tab} type={tab} part={part as CategoryPart} records={data.records.filter((r) => r.type === tab)} templates={data.templates} homePlans={data.homePlans} canEdit={data.canEdit} /> : (
            <Overview data={data} onPlan={(p) => { setNote(""); setVendor(undefined); setPlan(p ? { plan: p } : {}); }} onVendor={(v) => { setNote(""); setPlan(undefined); setVendor(v ? { vendor: v } : {}); }} onSaved={saved} />
          )}
        </>
      ) : null}
    </Shell>
  );
}

function Stat({ to, label, n, about, tone }: { to: string; label: string; n: number; about: string; tone?: "alarm" | "amber" }) {
  return (
    <Link to={to} className="rounded-xl">
      <Card className={cn("h-full p-4 hover:bg-accent", tone === "alarm" && n > 0 && "border-destructive/50")}>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className={cn("text-2xl font-semibold", n > 0 && tone === "alarm" && "text-destructive", n > 0 && tone === "amber" && "text-amber-700 dark:text-amber-400")}>{n}</p>
        <p className="text-sm text-muted-foreground">{about}</p>
      </Card>
    </Link>
  );
}

function Overview({ data, onPlan, onVendor, onSaved }: { data: BindersView; onPlan: (p?: HomePlan) => void; onVendor: (v?: Vendor) => void; onSaved: Saved }) {
  const attention = data.records.filter(needsAttention), missing = data.records.filter((r) => r.missing.length);
  const roofs = misfiled(data.records), area = data.records.filter((r) => r.type === "area").length;
  const [params] = useSearchParams();
  const show = params.get("show") === "missing" ? "missing" : "attention";
  const list = show === "missing" ? missing : attention;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat to="/binder" label="Total items" n={data.records.length} about={`Across ${TYPES.length} categories`} />
        <Stat to="/binder?show=missing" label="Missing info" n={missing.length} about="Details still blank" tone="amber" />
        <Stat to="/binder?show=attention" label="Needs attention" n={attention.length} about="Due, urgent or expired" tone="alarm" />
        <Stat to="/binder?tab=area" label="House & Yard" n={area} about={`${data.templates.filter((t) => t.type === "area").length} templates ready`} />
      </div>
      {data.canEdit && roofs.length ? <Roofs roofs={roofs} /> : null}
      <Card className="p-4">
        <h2 className="pb-3 font-semibold">{show === "missing" ? "Missing details" : "Needs attention"}</h2>
        {list.length ? (
          <ul className="space-y-2">
            {list.map((r) => <Row key={r.id} record={r}>{show === "missing" ? <span className="block text-sm text-muted-foreground">Still to fill in: {r.missing.join(", ")}</span> : null}</Row>)}
          </ul>
        ) : <p className="text-muted-foreground">{show === "missing" ? "Every item has its details." : "Nothing is due soon."}</p>}
      </Card>
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3 pb-3">
          <h2 className="me-auto font-semibold">Vendors</h2>
          {data.canEdit ? <Button size="sm" variant="outline" onClick={() => onVendor()}>Add vendor</Button> : null}
        </div>
        {data.vendors.length ? (
          <ul className="divide-y divide-border">
            {data.vendors.map((v) => (
              <li key={v.id} className="flex items-start gap-3 py-2">
                <div className="me-auto min-w-0">
                  <p className="break-words font-medium">{v.name}</p>
                  <p className="break-words text-sm text-muted-foreground">{[v.trade, v.contact].filter(Boolean).join(" · ")}</p>
                  <p className="flex flex-wrap gap-x-3 break-all text-sm">
                    {v.phone ? <a className="underline" href={`tel:${v.phone.replace(/[^0-9+]/g, "")}`}>{v.phone}</a> : null}
                    {v.email ? <a className="underline" href={`mailto:${v.email}`}>{v.email}</a> : null}
                    {!v.phone && !v.email ? <span className="text-muted-foreground">No phone or email</span> : null}
                  </p>
                  {v.notes ? <p className="whitespace-pre-line break-words text-sm text-muted-foreground">{v.notes}</p> : null}
                  <Services vendor={v} canEdit={data.canEdit} />
                  <div><Files recordType="vendor" recordId={v.id} of={v.name} /></div>
                </div>
                {data.canEdit ? <Button size="sm" variant="ghost" aria-label={`Edit ${v.name}`} onClick={() => onVendor(v)}>Edit</Button> : null}
              </li>
            ))}
          </ul>
        ) : <p className="text-muted-foreground">No vendors yet. Add the companies this home uses.</p>}
      </Card>
      {data.homePlans.map((p) => <HomePlanCard key={p.id} plan={p} count={data.records.filter((r) => r.homePlanId === p.id).length} {...(data.canEdit && { onEdit: () => onPlan(p), onSaved })} />)}
      {data.canEdit ? <Button size="sm" variant="outline" onClick={() => onPlan()}>Add home warranty</Button> : null}
    </div>
  );
}

function Roofs({ roofs }: { roofs: BookSummary[] }) {
  const { busy, problem, save } = useMove();
  const move = async () => { for (const r of roofs) await save("move_record", { assetId: r.id, type: "area", template: "roof" }); };
  return (
    <Banner>
      <div className="min-w-0 flex-1 basis-60">
        <p className="font-medium">{roofs.length === 1 ? "1 roof is" : `${roofs.length} roofs are`} filed under Other</p>
        <p className="break-words text-sm text-muted-foreground">{roofs.map((r) => r.name).join(", ")}. The roof and gutters template is under House & Yard.</p>
        {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
      </div>
      <Button variant="outline" className={AMBER} disabled={busy} onClick={() => void move()}>Move to House & Yard</Button>
    </Banner>
  );
}

const Banner = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-600/40 bg-amber-500/10 p-4">{children}</div>;
