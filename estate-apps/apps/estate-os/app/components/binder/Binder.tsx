// One record in the binder: what it is, what it needs, what was done, and what is under warranty.
import { IconChevronLeft, IconPlus } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";

import { Files } from "@/components/binder/Files";
import { HomePlanCard } from "@/components/binder/HomePlanCard";
import { MileageForm, RecordForm, RoutineForm, WarrantyForm, WorkForm } from "@/components/binder/forms";
import { useMove } from "@/components/binder/Move";
import { kind } from "@/components/binder/Records";
import { Shell } from "@/components/binder/Shell";
import { VehicleDetails, VehicleHero } from "@/components/binder/Vehicle";
import { Badge } from "@/components/ui/badge";
import { field, useSave, type Saved } from "@/components/form";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { date, due, ends, every, miles, money, TYPES, waterFacts } from "@/lib/binder";
import { useHousehold, type Paper, type Routine, type BinderView } from "@/lib/household";

type Open = { form: "details" | "mileage" | "work" | "warranty" | "routine"; routine?: Routine };
const STATUS = { overdue: "Overdue", soon: "Due soon", later: "" };

export default function Binder() {
  const { id } = useParams();
  const { data: view, error, isPending } = useHousehold<BinderView>("view_binder", { assetId: id });
  const [open, setOpen] = useState<Open>();
  const [note, setNote] = useState("");
  const client = useQueryClient();

  const show = (next: Open) => { setNote(""); setOpen(next); };
  const saved: Saved = (said) => {
    setOpen(undefined);
    setNote(said);
    void client.invalidateQueries({ queryKey: ["household"] });
  };
  // A link to "#history" arrives before the record does, so scroll once it is on the page.
  const { hash } = useLocation(), ready = Boolean(view);
  useEffect(() => { if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [ready, hash]);
  const close = { onSaved: saved, onClose: () => setOpen(undefined) };
  // A new form for each thing opened, so nothing typed for one carries over to another.
  const key = `${open?.form}-${open?.routine?.id}`;

  return (
    <Shell tab={view?.record.type}>
      <Link to={view ? `/binder?tab=${view.record.type}` : "/binder"} className="inline-flex min-h-9 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><IconChevronLeft className="size-4" aria-hidden />{TYPES.find(([type]) => type === view?.record.type)?.[1] ?? "Binder"}</Link>
      {error ? <p role="alert" className="py-4 text-destructive">{error.message}</p> : null}
      {isPending && !error ? <p className="py-4 text-muted-foreground">Opening the binder…</p> : null}
      {view ? (
        <>
          {view.record.type === "vehicle" ? <VehicleHero key={view.record.id} view={view} onMileage={() => show({ form: "mileage" })} onEdit={() => show({ form: "details" })} /> : (
            <header className="flex flex-wrap items-start gap-3 pb-4 pt-2">
              <div className="me-auto min-w-0">
                <h2 className="break-words text-xl font-semibold">{view.record.name}</h2>
                <p className="text-muted-foreground">{[kind(view.record), view.record.zone].filter(Boolean).join(" · ")}</p>
              </div>
              {view.canEdit ? <CategoryPick key={view.record.type} id={view.record.id} type={view.record.type} /> : null}
            </header>
          )}
          <div aria-live="polite">{note ? <p className="pb-4">{note}</p> : null}</div>
          {open?.form === "details" ? <RecordForm key={key} record={view.record} template={view.template} templates={view.templates} vendors={view.vendors} today={view.today} {...close} /> : null}
          {open?.form === "mileage" ? <MileageForm key={key} view={view} {...close} /> : null}
          {open?.form === "work" ? <WorkForm key={key} view={view} routine={open.routine} {...close} /> : null}
          {open?.form === "warranty" ? <WarrantyForm key={key} view={view} {...close} /> : null}
          {open?.form === "routine" ? <RoutineForm key={key} view={view} routine={open.routine} {...close} /> : null}
          <div className="space-y-4">
            {view.record.type === "vehicle" ? <VehicleDetails view={view} /> : <Details view={view} show={show} />}
            {view.homePlan ? <HomePlanCard plan={view.homePlan} /> : null}
            <Section title="Routine care" empty="Nothing set up yet, such as a yearly service." button={view.canEdit ? <Button size="sm" onClick={() => show({ form: "routine" })}><IconPlus className="size-4" aria-hidden />Add routine</Button> : null}>
              {view.routines.map((r) => (
                <Line key={r.id} title={r.title} badge={STATUS[r.status]} alarming={r.status === "overdue"} facts={[every(r), `next due ${due(r)}`, r.forWarranty && (r.status === "overdue" ? "a warranty depends on this, so do it now" : "a warranty depends on this")]}>
                  <Button size="sm" variant="ghost" className="text-orange-700 hover:text-orange-700 dark:text-orange-400 dark:hover:text-orange-400" aria-label={`Log ${r.title} as done`} onClick={() => show({ form: "work", routine: r })}>Log as done</Button>
                  {view.canEdit ? <Button size="sm" variant="ghost" aria-label={`Edit ${r.title}`} onClick={() => show({ form: "routine", routine: r })}>Edit</Button> : null}
                  {view.canEdit ? <Remove assetId={view.record.id} kind="routine" id={r.id} title={r.title} ask="Stop this routine?" onSaved={saved} /> : null}
                </Line>
              ))}
            </Section>
            <Section id="history" title="Maintenance log" empty="Nothing logged yet." note={view.spentCents ? `${money(view.spentCents)} recorded so far` : undefined} button={<Button size="sm" onClick={() => show({ form: "work" })}>Log work</Button>}>
              {view.log.map((e) => {
                const warranty = view.warranties.find((w) => w.entryId === e.id);
                return (
                  <Line key={e.id} title={e.note} extra={<Files recordType="entry" recordId={e.id} of={e.note} />} facts={[date(e.happenedOn, e.happenedOnPrecision), e.mileage !== null && miles(e.mileage, view.record.meter), ...waterFacts(e), e.vendor, e.costCents !== null && money(e.costCents), warranty && `Warranty: ${ends(warranty, view.record.meter)}`]}>
                    {view.canEdit ? <Remove assetId={view.record.id} kind="entry" id={e.id} title={e.note} ask={warranty ? "Remove this and its warranty?" : "Remove this from the log?"} onSaved={saved} /> : null}
                  </Line>
                );
              })}
            </Section>
            <Section title="Warranties" empty="No warranties saved." button={<Button size="sm" onClick={() => show({ form: "warranty" })}>Add warranty</Button>}>
              {view.warranties.map((w) => (
                <PaperLine key={w.id} paper={{ ...w, unit: view.record.meter }}>{view.canEdit ? <Remove assetId={view.record.id} kind="warranty" id={w.id} title={w.title} ask="Remove this warranty?" onSaved={saved} /> : null}</PaperLine>
              ))}
            </Section>
            {view.otherPapers.length ? <Section title="Registration and insurance" empty="">{view.otherPapers.map((p) => <PaperLine key={p.id} paper={{ ...p, unit: view.record.meter }} />)}</Section> : null}
            {view.canEdit ? <RemoveItem key={view.record.id} id={view.record.id} name={view.record.name} type={view.record.type} /> : null}
          </div>
        </>
      ) : null}
    </Shell>
  );
}

function CategoryPick({ id, type }: { id: string; type: string }) {
  const { busy, problem, save } = useMove();
  return (
    <label className="text-sm text-muted-foreground">Category
      <select className={field} value={type} disabled={busy} onChange={(e) => void save("move_record", { assetId: id, type: e.target.value })}>
        {TYPES.filter(([t]) => t !== "vehicle").map(([t, name]) => <option key={t} value={t}>{name}</option>)}
      </select>
      {problem ? <span role="alert" className="block text-destructive">{problem}</span> : null}
    </label>
  );
}

function RemoveItem({ id, name, type }: { id: string; name: string; type: string }) {
  const [asking, setAsking] = useState(false);
  const client = useQueryClient(), navigate = useNavigate();
  // Leave the page before reloading, or it would ask for the item that has just gone.
  const { busy, problem, save } = useSave(() => { void navigate(`/binder?tab=${type}`); void client.invalidateQueries({ queryKey: ["household"] }); });
  if (!asking) return <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>Remove item</Button>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="w-full text-sm">Remove {name}? Its routines and warranties go with it, and jobs those routines opened are skipped. Its history stays in the records. You can't bring it back from the app.</p>
      <Button size="sm" variant="destructive" disabled={busy} onClick={() => void save("remove_item", { assetId: id })}>Remove item</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => setAsking(false)}>Keep it</Button>
      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
    </div>
  );
}

function Details({ view: { record: v, vendors, canEdit, water, otherPapers }, show }: { view: BinderView; show: (open: Open) => void }) {
  const hours = v.meter === "hours", car = v.type === "vehicle" && !hours, since = v.installedOn && date(v.installedOn, v.installedOnPrecision), company = vendors.find((x) => x.id === v.vendorId)?.name;
  const registration = otherPapers.find((p) => p.type === "registration");
  const reading = v.mileage === null ? null : `${miles(v.mileage, v.meter)}${v.mileageOn ? `, read ${date(v.mileageOn, v.mileageOnPrecision)}` : ""}`;
  const facts: [string, string | null | undefined][] = hours
    ? [["Engine hours", reading], ...(v.serialNumber ? [["Serial number", v.serialNumber] as [string, string]] : []), ...(v.vin ? [["VIN", v.vin] as [string, string]] : []), ...(v.plate ? [["Registration number", v.plate] as [string, string]] : []), ...(registration ? [["Registration", registration.expiresOn ? `${registration.ended ? "Ended" : "Due"} ${date(registration.expiresOn, registration.expiresOnPrecision)}` : registration.title] as [string, string]] : []), ["Bought on", since], ["Usual shop", company]]
    : car
    ? [["VIN", v.vin], ["Mileage", reading], ["License plate", v.plate], ["Registration", registration && (registration.expiresOn ? `${registration.ended ? "Ended" : "Due"} ${date(registration.expiresOn, registration.expiresOnPrecision)}` : registration.title)], ["Bought on", since], ["Usual shop", company]]
    : [...(v.type === "area" && !(v.serialNumber || since) ? [] : ([["Serial number", v.serialNumber], ["Installed on", since]] as [string, string | null][])), ["Usual company", company]];
  facts.push(...Object.entries(v.specs));
  const blank = v.missing.filter((label) => !facts.some(([name]) => name === label));
  const latest = water[0];
  return (
    <Card className="p-4" role="region" aria-label="Details">
      <div className="flex flex-wrap items-center gap-2 pb-4">
        <h2 className="me-auto font-semibold">Details</h2>
        {v.type === "vehicle" ? <Button size="sm" onClick={() => show({ form: "mileage" })}>{hours ? "Update engine hours" : "Update mileage"}</Button> : null}
        {canEdit ? <Button size="sm" onClick={() => show({ form: "details" })}>Edit details</Button> : null}
      </div>
      {latest ? <p className="pb-4"><span className="text-lg font-semibold">{waterFacts(latest).join(" · ")}</span><span className="block text-sm text-muted-foreground">Checked {date(latest.on, latest.onPrecision)}. High means above 80 psi, or above 500 ppm.</span></p> : null}
      <dl className="grid gap-3 sm:grid-cols-2">
        {facts.map(([name, value]) => <div key={name}><dt className="text-sm text-muted-foreground">{name}</dt><dd className="break-words">{value || "Not recorded"}</dd></div>)}
      </dl>
      {blank.length ? <p className="pt-3 text-sm text-muted-foreground">Still to fill in: {blank.join(", ")}</p> : null}
      <div className="pt-3"><Files recordType="asset" recordId={v.id} of={v.name} /></div>
    </Card>
  );
}

function Section({ id, title, note, empty, button, children }: { id?: string; title: string; note?: string | undefined; empty: string; button?: ReactNode; children: ReactNode[] }) {
  return (
    <Card id={id} className="scroll-mt-4 p-4">
      <div className="flex flex-wrap items-center gap-2 pb-2">
        <h2 className="font-semibold">{title}</h2>
        {note ? <span className="text-sm text-muted-foreground">{note}</span> : null}
        <span className="ms-auto">{button}</span>
      </div>
      {children.length ? <ul className="divide-y divide-border">{children}</ul> : <p className="text-muted-foreground">{empty}</p>}
    </Card>
  );
}

function Line({ title, badge, alarming, facts, extra, children }: { extra?: ReactNode; title: string; badge?: string; alarming?: boolean; facts: (string | null | false | undefined)[]; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-2 py-3">
      <div className="min-w-0 flex-1 basis-60">
        <div className="break-words font-medium">{title}{badge ? <Badge variant="secondary" className={alarming ? "ms-2 rounded-md bg-orange-600/15 text-orange-700 dark:text-orange-400" : "ms-2 rounded-md"}>{badge}</Badge> : null}</div>
        <p className="break-words text-sm text-muted-foreground">{facts.filter(Boolean).join(" · ")}</p>
      </div>
      <div className="flex flex-wrap items-center divide-x divide-border">{children}</div>
      {extra ? <div className="w-full">{extra}</div> : null}
    </li>
  );
}

const PaperLine = ({ paper: p, children }: { paper: Paper; children?: ReactNode }) => (
  <Line title={p.title} badge={p.ended ? "Ended" : ""} facts={[p.expiresOn || p.expiresMiles ? `${p.ended ? "Ended" : "Ends"} ${ends(p)}` : "Lifetime", p.covers, p.vendor]}>{children}</Line>
);

function Remove({ assetId, kind: what, id, title, ask, onSaved }: { assetId: string; kind: "entry" | "warranty" | "routine"; id: string; title: string; ask: string; onSaved: Saved }) {
  const [asking, setAsking] = useState(false);
  const { busy, problem, save } = useSave(onSaved);
  if (!asking) return <Button size="sm" variant="ghost" className="text-destructive" aria-label={`Remove ${title}`} onClick={() => setAsking(true)}>Remove</Button>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm">{ask}</span>
      <Button size="sm" variant="destructive" disabled={busy} onClick={() => void save("remove_from_binder", { assetId, kind: what, id })}>Remove</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => setAsking(false)}>Keep it</Button>
      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
    </div>
  );
}
