// The forms that fill the binder. The household records check everything again.
import { useState, type ReactNode } from "react";

import { field, Panel, Pick, useSave, type Saved } from "@/components/form";
import { When } from "@/components/binder/When";
import { Button } from "@/components/ui/button";
import { addDays } from "@/lib/dates";
import { every, fromDays, nextSeason, toCents, toDays, toNumber, type Unit } from "@/lib/binder";
import { said } from "@/lib/when";
import type { BinderView, Book, BookSummary, BookType, HomePlan, Routine, Template, TemplateRoutine, Vendor } from "@/lib/household";

type Close = { onSaved: Saved; onClose: () => void };

/** Reads the form's own fields, so each one doesn't need its own state. */
function BinderForm({ title, action, button = "Save", read, children, onSaved, onClose }: Close & { title: string; action: string; button?: string; read: (typed: (name: string) => string) => unknown; children: ReactNode }) {
  const { busy, problem, save } = useSave(onSaved);
  return (
    <Panel title={title}>
      <form
        className="grid gap-3 pt-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          void save(action, read((name) => String(data.get(name) ?? "").trim()));
        }}
      >
        {children}
        {problem ? <p role="alert" className="text-destructive sm:col-span-2">{problem}</p> : null}
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" size="sm" disabled={busy}>{button}</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onClose}>Close</Button>
        </div>
      </form>
    </Panel>
  );
}

const WHOLE = "[0-9, ]*";
const AMOUNT = { inputMode: "decimal", pattern: "\\$?[0-9, ]*\\.?[0-9]{0,2}", title: "An amount, such as 95.00", placeholder: "0.00", autoComplete: "off" } as const;
function Field({ label, wide, ...input }: { label: string; wide?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label className={wide ? "sm:col-span-2" : undefined}>{label}<input className={field} {...input} /></label>;
}
/** A whole number, such as miles. */
const Miles = (props: { label: string; name: string; defaultValue?: number | undefined; required?: boolean }) => <Field {...props} inputMode="numeric" pattern={WHOLE} title="Numbers only" autoComplete="off" />;

/** A new record starts from a common kind of thing, with its usual routines to tick. */
export function RecordForm({ record: v, template, templates, first, vendors = [], today, ...close }: Close & { record?: Book; template?: Template; templates: Template[]; first?: BookType | undefined; vendors?: BinderView["vendors"]; today: string }) {
  const [vendorId, setVendorId] = useState(v?.vendorId ?? "");
  const [picked, setPicked] = useState(template?.key ?? templates.find((x) => x.type === first)?.key ?? templates[0]!.key);
  const [specs, setSpecs] = useState<Record<string, string>>(v?.specs ?? {});
  const setSpec = (label: string, value: string) => setSpecs((was) => ({ ...was, [label]: value }));
  const [ticked, setTicked] = useState<Record<string, string>>({});
  const [done, setDone] = useState<Record<string, string>>({});
  const starter = templates.find((x) => x.key === picked)!;
  const others = Object.keys(specs).filter((label) => !starter.fields.some((f) => f.label === label));
  const type = v?.type ?? starter.type, vehicle = type === "vehicle", area = type === "area";
  // A boat or a mower is filed with the vehicles, but counts engine hours and may have no VIN or plate.
  const hours = vehicle && starter.meter === "hours", car = vehicle && !hours;
  const boat = picked === "boat", serial = picked === "equipment" || Boolean(v?.serialNumber);
  // An area of the house has no make or serial number, unless it was moved here with them. Hiding those would erase them on save.
  const bare = area && !(v?.make || v?.model || v?.serialNumber || v?.installedOn);
  const firstDue = (r: TemplateRoutine) => (r.season ? nextSeason(r.season, today) : addDays(today, r.days!));
  // Without today's mileage there is nothing to count from, so the care goes by date alone.
  const routines = (now?: number) => starter.routines.filter((r) => ticked[r.title] !== undefined).map((r) => ({ title: r.title, ...(r.season ? { yearly: true } : { days: r.days }), ...(done[r.title] && !r.season ? { lastDone: done[r.title] } : { nextDue: ticked[r.title], ...(done[r.title] && { lastDone: done[r.title] }) }), ...(r.everyMiles && now !== undefined && { everyMiles: r.everyMiles, nextDueMiles: now + r.everyMiles }) }));
  return (
    <BinderForm
      {...close}
      title={v ? "Edit details" : "Add to the binder"}
      action="save_record"
      read={(t) => ({ assetId: v?.id, type, template: picked, specs: Object.fromEntries(Object.entries({ ...specs, ...(t("newLabel") && t("newValue") && { [t("newLabel")]: t("newValue") }) }).map(([label, value]) => [label, value.trim()]).filter(([, value]) => value)), name: t("name"), year: toNumber(t("year")), make: t("make") || undefined, model: t("model") || undefined, vin: t("vin") || undefined, plate: t("plate") || undefined, serialNumber: t("serial") || undefined, zone: t("zone") || undefined, installedOn: t("installedOn") || undefined, vendorId: vendorId || undefined, ...(!v && { mileage: toNumber(t("mileage")), routines: routines(toNumber(t("mileage"))) }) })}
    >
      {templates.length > 1 ? (
        <label className="sm:col-span-2">What is it?
          <select className={field} value={picked} onChange={(e) => { setPicked(e.target.value); setTicked({}); setDone({}); if (!v) setSpecs({}); }}>{templates.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}</select>
        </label>
      ) : null}
      <Field key={v ? "name" : `name-${picked}`} wide label="Name" name="name" required maxLength={100} defaultValue={v?.name ?? starter.title} />
      {vehicle ? <Field label="Year" name="year" inputMode="numeric" pattern="[0-9]{4}" title="Four numbers" defaultValue={v?.year ?? ""} /> : null}
      {bare ? null : <Field label="Make" name="make" maxLength={60} defaultValue={v?.make ?? ""} />}
      {bare ? null : <Field label="Model" name="model" maxLength={60} defaultValue={v?.model ?? ""} />}
      {vehicle && !v ? <Miles label={hours ? "Engine hours today" : "Mileage today"} name="mileage" /> : null}
      {car || boat || v?.plate ? <Field label={boat ? "Registration number" : "License plate"} name="plate" maxLength={20} defaultValue={v?.plate ?? ""} autoComplete="off" /> : null}
      {car || v?.vin ? <Field wide label="VIN" name="vin" maxLength={30} defaultValue={v?.vin ?? ""} autoComplete="off" autoCapitalize="characters" spellCheck={false} /> : null}
      {(vehicle ? serial : !bare) ? <Field label="Serial number" name="serial" maxLength={80} defaultValue={v?.serialNumber ?? ""} autoComplete="off" /> : null}
      {bare ? null : <When wide label={vehicle ? "Bought on" : "Installed on"} name="installedOn" max={today} value={said(v?.installedOn, v?.installedOnPrecision)} />}
      <Field label={vehicle ? "Kept at" : "Where it is"} name="zone" maxLength={60} defaultValue={v?.zone ?? ""} />
      <Pick label={vehicle ? "Usual shop" : "Usual company"} value={vendorId} onChange={setVendorId} items={vendors} />
      {starter.fields.map((f) => <Spec key={f.label} label={f.label} hint={f.hint} options={f.options} value={specs[f.label] ?? ""} onChange={(value) => setSpec(f.label, value)} />)}
      {others.map((label) => <Spec key={label} label={label} value={specs[label]!} onChange={(value) => setSpec(label, value)} />)}
      <details className="sm:col-span-2">
        <summary className="cursor-pointer">Add another detail</summary>
        <div className="grid gap-3 pt-3 sm:grid-cols-2">
          <Field label="What it is" name="newLabel" maxLength={60} autoComplete="off" />
          <Field label="Detail" name="newValue" maxLength={500} autoComplete="off" />
        </div>
      </details>
      <p className="text-sm text-muted-foreground sm:col-span-2">Leave anything blank that you don't have yet. Don't keep alarm or gate codes here.</p>
      {!v && starter.routines.length ? (
        <fieldset className="min-w-0 sm:col-span-2">
          <legend className="font-medium">Routine care to start with</legend>
          <p className="pb-2 text-sm text-muted-foreground">Common starting points. The maker's manual and your warranty come first, and you can change these later.</p>
          <ul className="space-y-1">
            {starter.routines.map((r) => (
              <li key={r.title} className="flex flex-wrap items-center gap-2">
                <label className="flex min-h-10 min-w-0 flex-1 basis-60 items-center gap-2">
                  <input type="checkbox" className="size-4 shrink-0" checked={ticked[r.title] !== undefined} onChange={(e) => setTicked(({ [r.title]: _, ...rest }) => (e.target.checked ? { ...rest, [r.title]: firstDue(r) } : rest))} />
                  <span>{r.title} <span className="text-sm text-muted-foreground">{every({ days: r.days ?? null, everyMiles: r.everyMiles ?? null, unit: starter.meter ?? "miles" }).toLowerCase()}</span></span>
                </label>
                {ticked[r.title] !== undefined ? (
                  <div className="grid w-full gap-2 pb-3 ps-6 text-sm">
                    <When label="Last done, if you know" start="month" max={today} value={done[r.title]} onChange={(value) => setDone((all) => ({ ...all, [r.title]: value }))} />
                    {done[r.title] && !r.season ? <p className="text-muted-foreground">Next due is worked out from that.</p> : <label>First due<input type="date" required className={field} value={ticked[r.title]} onChange={(e) => setTicked((all) => ({ ...all, [r.title]: e.target.value }))} /></label>}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </fieldset>
      ) : null}
    </BinderForm>
  );
}

function Spec({ label, hint, options, value, onChange }: { label: string; hint?: string | undefined; options?: string[] | undefined; value: string; onChange: (value: string) => void }) {
  if (!options) return <Field label={label} maxLength={500} placeholder={hint} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />;
  // Keeps a saved answer that isn't on the list, such as one the Chief of Staff wrote down.
  return (
    <label>{label}
      <select className={field} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Not recorded</option>
        {[...new Set([...options, ...(value ? [value] : [])])].map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
}

/** The home warranty: who to call, what they ask for, and which things it covers. */
export function VendorForm({ vendor: v, ...close }: Close & { vendor?: Vendor | undefined }) {
  return (
    <BinderForm {...close} title={v ? `Edit "${v.name}"` : "Add a vendor"} action="save_vendor" read={(t) => ({ vendorId: v?.id, name: t("name"), trade: t("trade"), contact: t("contact") || undefined, phone: t("phone") || undefined, email: t("email") || undefined, notes: t("notes") || undefined })}>
      <Field label="Name" name="name" required maxLength={100} defaultValue={v?.name} autoComplete="off" />
      <Field label="What they do" name="trade" required maxLength={60} defaultValue={v?.trade} placeholder="Plumbing" autoComplete="off" />
      <Field label="Contact person (optional)" name="contact" wide maxLength={100} defaultValue={v?.contact ?? ""} autoComplete="off" />
      <Field label="Phone (optional)" name="phone" type="tel" maxLength={40} defaultValue={v?.phone ?? ""} autoComplete="off" />
      <Field label="Email (optional)" name="email" type="email" maxLength={200} defaultValue={v?.email ?? ""} autoComplete="off" />
      <label className="sm:col-span-2">Notes (optional)<textarea className={`${field} h-24 py-2`} name="notes" maxLength={1000} defaultValue={v?.notes ?? ""} placeholder="Address, hours, account number" /></label>
      <p className="text-sm text-muted-foreground sm:col-span-2">Don't keep alarm or gate codes here.</p>
    </BinderForm>
  );
}

export function HomePlanForm({ plan: p, records, ...close }: Close & { plan?: HomePlan | undefined; records: BookSummary[] }) {
  const [covered, setCovered] = useState(() => new Set(records.filter((r) => p && r.homePlanId === p.id).map((r) => r.id)));
  const choices = records.filter((r) => r.type !== "vehicle");
  return (
    <BinderForm
      {...close}
      title={p ? "Edit the home warranty" : "Add a home warranty"}
      action="save_home_plan"
      read={(t) => ({ planId: p?.id, company: t("company"), title: t("title") || t("company"), person: t("person") || undefined, phone: t("phone") || undefined, email: t("email") || undefined, policyNumber: t("policy") || undefined, claimFeeCents: toCents(t("fee")), covers: t("covers") || undefined, expiresOn: t("expiresOn") || undefined, assetIds: [...covered] })}
    >
      <Field label="Company" name="company" required maxLength={100} defaultValue={p?.company} />
      <Field label="Plan name" name="title" maxLength={150} defaultValue={p?.title} />
      <Field label="Contact person" name="person" maxLength={100} defaultValue={p?.person} autoComplete="off" />
      <Field label="Phone for claims" name="phone" type="tel" maxLength={40} defaultValue={p?.phone} autoComplete="off" />
      <Field label="Email" name="email" type="email" defaultValue={p?.email} autoComplete="off" />
      <Field label="Policy number" name="policy" maxLength={60} defaultValue={p?.policyNumber} autoComplete="off" />
      <Field label="Fee for each claim" name="fee" {...AMOUNT} defaultValue={p?.claimFeeCents === undefined ? "" : (p.claimFeeCents / 100).toFixed(2)} />
      <When wide label="Ends on" name="expiresOn" value={said(p?.expiresOn, p?.expiresOnPrecision)} />
      <label className="sm:col-span-2">What it covers, and its limits<textarea className={`${field} h-24 py-2`} name="covers" maxLength={1000} defaultValue={p?.covers ?? ""} /></label>
      {choices.length ? (
        <fieldset className="min-w-0 sm:col-span-2">
          <legend className="pb-1 font-medium">Covered items</legend>
          <ul className="grid max-h-72 overflow-y-auto rounded-md border border-border p-2 sm:grid-cols-2">
            {choices.map((r) => (
              <li key={r.id}><label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-4 shrink-0" checked={covered.has(r.id)} onChange={(e) => setCovered((was) => { const now = new Set(was); if (e.target.checked) now.add(r.id); else now.delete(r.id); return now; })} />{r.name}</label></li>
            ))}
          </ul>
        </fieldset>
      ) : null}
    </BinderForm>
  );
}

export function MileageForm({ view, ...close }: Close & { view: BinderView }) {
  return (
    <BinderForm {...close} title={view.record.meter === "hours" ? "Update engine hours" : "Update mileage"} action="add_mileage" read={(t) => ({ assetId: view.record.id, mileage: toNumber(t("mileage")), happenedOn: t("on") })}>
      <Miles label={view.record.meter === "hours" ? "Hours on the engine meter" : "Miles on the odometer"} name="mileage" required />
      <Field label="Read on" name="on" type="date" required max={view.today} defaultValue={view.today} />
    </BinderForm>
  );
}

const readWarranty = (t: (name: string) => string, lifetime: boolean) => ({ title: t("warranty"), covers: t("covers") || undefined, expiresOn: t("expiresOn") || undefined, expiresMiles: toNumber(t("expiresMiles")), lifetime });

function WarrantyFields({ car, hours, lifetime, setLifetime }: { car: boolean; hours: boolean; lifetime: boolean; setLifetime: (on: boolean) => void }) {
  return (
    <>
      <Field wide label="What is under warranty" name="warranty" required maxLength={150} />
      <Field wide label="What it covers (optional)" name="covers" maxLength={500} placeholder="Part and labor, receipt needed" />
      <label className="flex min-h-10 items-center gap-2 sm:col-span-2"><input type="checkbox" className="size-4" checked={lifetime} onChange={(e) => setLifetime(e.target.checked)} />Lifetime warranty</label>
      {lifetime ? null : (
        <>
          <When wide label="Ends on" name="expiresOn" />
          {car ? <Miles label={hours ? "Or ends at (engine hours)" : "Or ends at (odometer miles)"} name="expiresMiles" /> : null}
        </>
      )}
    </>
  );
}

export function WarrantyForm({ view, ...close }: Close & { view: BinderView }) {
  const [lifetime, setLifetime] = useState(false);
  const [vendorId, setVendorId] = useState("");
  return (
    <BinderForm {...close} title="Add a warranty" action="save_warranty" read={(t) => ({ assetId: view.record.id, vendorId: vendorId || undefined, ...readWarranty(t, lifetime) })}>
      <WarrantyFields hours={view.record.meter === "hours"} car={view.record.type === "vehicle"} lifetime={lifetime} setLifetime={setLifetime} />
      <Pick label="Who backs it (optional)" value={vendorId} onChange={setVendorId} items={view.vendors} />
    </BinderForm>
  );
}

export function WorkForm({ view, routine, ...close }: Close & { view: BinderView; routine?: Routine | undefined }) {
  const [vendorId, setVendorId] = useState(view.record.vendorId ?? "");
  const [scheduleId, setScheduleId] = useState(routine?.id ?? "");
  const [warranty, setWarranty] = useState(false);
  const [lifetime, setLifetime] = useState(false);
  return (
    <BinderForm
      {...close}
      title={routine ? `Log "${routine.title}" as done` : "Log work"}
      action="log_work"
      button="Add to the log"
      read={(t) => ({ assetId: view.record.id, note: t("note"), happenedOn: t("on"), mileage: toNumber(t("mileage")), pressurePsi: toNumber(t("pressure")), tdsPpm: toNumber(t("tds")), costCents: toCents(t("cost")), vendorId: vendorId || undefined, scheduleId: scheduleId || undefined, ...(warranty && { warranty: readWarranty(t, lifetime) }) })}
    >
      <Field wide label="What was done" name="note" required maxLength={1000} defaultValue={routine?.title} />
      <When wide label="Date" name="on" required max={view.today} value={view.today} />
      {view.record.type === "vehicle" ? <Miles label={view.record.meter === "hours" ? "Engine hours" : "Mileage"} name="mileage" /> : null}
      <Field label="Cost" name="cost" {...AMOUNT} />
      <Pick label="Done by" value={vendorId} onChange={setVendorId} items={view.vendors} />
      {view.routines.length ? <Pick label="Counts as this routine" value={scheduleId} onChange={setScheduleId} items={view.routines.map((r) => ({ id: r.id, name: r.title }))} /> : null}
      {view.record.type === "area" ? (
        <details className="sm:col-span-2" open={view.water.length > 0 || /water|pressure/i.test(`${view.record.name} ${routine?.title}`)}>
          <summary className="cursor-pointer">Water readings</summary>
          <div className="grid gap-3 pt-3 sm:grid-cols-2">
            <Miles label="Pressure (psi)" name="pressure" />
            <Miles label="Dissolved solids, TDS (ppm)" name="tds" />
          </div>
        </details>
      ) : null}
      <label className="flex min-h-10 items-center gap-2 sm:col-span-2"><input type="checkbox" className="size-4" checked={warranty} onChange={(e) => setWarranty(e.target.checked)} />It came with a warranty</label>
      {warranty ? <WarrantyFields hours={view.record.meter === "hours"} car={view.record.type === "vehicle"} lifetime={lifetime} setLifetime={setLifetime} /> : null}
    </BinderForm>
  );
}

export function RoutineForm({ view, routine: r, ...close }: Close & { view: BinderView; routine?: Routine | undefined }) {
  const was = r?.days ? fromDays(r.days) : { n: 6, unit: "months" as Unit };
  const [n, setN] = useState(String(was.n));
  const [unit, setUnit] = useState<Unit | "yearly">(r?.yearly ? "yearly" : was.unit);
  const [everyMiles, setEveryMiles] = useState(r?.everyMiles ? String(r.everyMiles) : "");
  // Filled in from today and the last reading, until the person types their own.
  const [on, setOn] = useState(r ? said(r.nextDue, r.nextDuePrecision) : undefined);
  const [lastDone, setLastDone] = useState("");
  const [at, setAt] = useState(r?.nextDueMiles ? String(r.nextDueMiles) : undefined);
  const yearly = unit === "yearly", days = yearly ? 365 : toDays(Number(n) || 0, unit);
  const step = toNumber(everyMiles);
  const nextDue = on ?? (days > 0 && days <= 3650 ? addDays(view.today, days) : "");
  // A counted routine takes its next date from the last time. A season keeps its own.
  const worked = Boolean(lastDone) && !yearly;
  const nextMiles = at ?? (step && view.record.mileage !== null ? String(view.record.mileage + step) : "");
  return (
    <BinderForm {...close} title={r ? `Edit "${r.title}"` : "Add routine care"} action="save_routine" read={(t) => ({ assetId: view.record.id, scheduleId: r?.id, title: t("title"), ...(yearly ? { yearly } : { days }), forWarranty: t("forWarranty") === "on", everyMiles: step, ...(lastDone && { lastDone }), ...(worked ? {} : { nextDue }), nextDueMiles: step ? toNumber(nextMiles) : undefined })}>
      <Field wide label="What needs doing" name="title" required maxLength={150} defaultValue={r?.title} list="common-routines" autoComplete="off" />
      <datalist id="common-routines">{view.template.routines.map((c) => <option key={c.title} value={c.title} />)}</datalist>
      <div className="flex min-w-0 gap-2">
        {yearly ? null : <label className="min-w-0 flex-1">Every<input className={field} type="number" required min={1} max={3650} value={n} onChange={(e) => setN(e.target.value)} /></label>}
        <label className="min-w-0 flex-1">How often
          <select className={field} value={unit} onChange={(e) => setUnit(e.target.value as Unit | "yearly")}><option value="months">months</option><option value="weeks">weeks</option><option value="days">days</option><option value="yearly">same date every year</option></select>
        </label>
      </div>
      {view.record.type === "vehicle" ? <Field label={view.record.meter === "hours" ? "Or every (engine hours, optional)" : "Or every (miles, optional)"} value={everyMiles} inputMode="numeric" pattern={WHOLE} title="Numbers only" onChange={(e) => setEveryMiles(e.target.value)} /> : null}
      <When wide label="Last done, if you know" start="month" max={view.today} value={lastDone} onChange={setLastDone} />
      {worked ? <p className="text-sm text-muted-foreground sm:col-span-2">Next due is worked out from that, and it goes in the log.</p> : <When wide label="Next due on" required value={nextDue} onChange={setOn} />}
      {step ? <Field label={view.record.meter === "hours" ? "Next due at (engine hours)" : "Next due at (odometer miles)"} required value={nextMiles} inputMode="numeric" pattern={WHOLE} title="Numbers only" onChange={(e) => setAt(e.target.value)} /> : null}
      <label className="flex min-h-10 items-center gap-2 sm:col-span-2"><input type="checkbox" className="size-4 shrink-0" name="forWarranty" defaultChecked={r?.forWarranty} />A warranty depends on this being done on time</label>
      <p className="text-sm text-muted-foreground sm:col-span-2">Use the intervals in the owner's manual. A ticket opens up to two weeks before the date{view.record.type === "vehicle" ? view.record.meter === "hours" ? ", or 10 engine hours before" : ", or 500 miles before the mileage" : ""}. For spring or fall care, choose "same date every year".</p>
    </BinderForm>
  );
}
