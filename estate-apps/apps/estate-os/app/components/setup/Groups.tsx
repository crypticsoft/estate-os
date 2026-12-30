// The form for each setup question. What is entered here is an ordinary record, the same as in the binder.
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";

import { AppliancesForm } from "@/components/binder/Appliances";
import { HomePlanForm } from "@/components/binder/forms";
import { HomePlanCard } from "@/components/binder/HomePlanCard";
import { Services } from "@/components/binder/Services";
import { When } from "@/components/binder/When";
import { field } from "@/components/form";
import { Rows } from "@/components/setup/Rows";
import { Button } from "@/components/ui/button";
import { askHousehold, type BindersView, type BookSummary } from "@/lib/household";
import { aboutYear, oilRoutine, registrationRoutine, systemInput, vehicleInput, vendorInput, yardInput, type NewVehicle, type SystemRow, type YardRow } from "@/lib/setupRows";

const said = async (name: string, input: unknown) => (await askHousehold<{ said: string }>(name, input)).said;

function Text({ label, value, onChange, wide, ...input }: { label: string; value: string; onChange: (v: string) => void; wide?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value">) {
  return <label className={wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>{label}<input className={field} autoComplete="off" maxLength={100} {...input} value={value} onChange={(e) => onChange(e.target.value)} /></label>;
}
const AGE = { inputMode: "numeric", pattern: "[0-9]{1,2}", title: "A whole number of years" } as const;
const Grid = ({ children }: { children: ReactNode }) => <div className="grid gap-2 sm:grid-cols-2">{children}</div>;
const Box = ({ title, children }: { title: string; children: ReactNode }) => <fieldset className="min-w-0 rounded-lg border border-border p-3"><legend className="px-1 font-medium">{title}</legend>{children}</fieldset>;

const TRADES: Record<string, string[]> = { trades: ["Plumbing", "Electrical", "AC and heating"], outdoors: ["Pest and termite", "Yard", "Pool"], others: ["Association", "Handyman"] };

function Companies({ question }: { question: string }) {
  const blank = (trade: string) => ({ trade, company: "", phone: "" });
  return (
    <>
      <p className="pt-2 text-sm text-muted-foreground">Fill in the ones you use. If one company does two things, type its name the same way both times.</p>
      <Rows
        start={TRADES[question]!.map(blank)}
        another={blank("")}
        filled={(r) => Boolean(r.company.trim())}
        noun={["company", "companies"]}
        // Read again each time, so the second job of one company is added to the first.
        save={async (row) => said("save_vendor", vendorInput(row, (await askHousehold<BindersView>("view_binders")).vendors))}
      >
        {(r, set) => (
          <div className="grid gap-2 sm:grid-cols-3">
            <Text label="What they do" value={r.trade} onChange={(trade) => set({ trade })} maxLength={60} />
            <Text label="Company" value={r.company} onChange={(company) => set({ company })} />
            <Text label="Phone" type="tel" value={r.phone} onChange={(phone) => set({ phone })} maxLength={40} />
          </div>
        )}
      </Rows>
    </>
  );
}

const SYSTEMS: Record<string, { names: [SystemRow["template"], string][]; another?: [SystemRow["template"], string]; last?: string }> = {
  hvac: { names: [["hvac", "AC and heating"]], another: ["hvac", "AC and heating, second unit"], last: "Last serviced" },
  water_heater: { names: [["water_heater", "Water heater"]], another: ["water_heater", "Second water heater"], last: "Last flushed" },
  panel_water: { names: [["system", "Electrical panel"], ["system", "Water treatment"]], last: "Last serviced" },
  roof: { names: [["roof", "Roof"]] },
};

function Systems({ question, today }: { question: string; today: string }) {
  const { names, another, last } = SYSTEMS[question]!;
  const blank = ([template, name]: [SystemRow["template"], string]): SystemRow => ({ template, name, years: "", last: "", material: "" });
  return (
    <>
      <p className="pt-2 text-sm text-muted-foreground">Add what you know. {last ? "A last date sets a yearly reminder." : ""}</p>
      <Rows start={names.map(blank)} another={another && blank(another)} anotherText="Add another unit" noun={["item", "items"]}
        // The names are filled in for you, so something else has to be typed before it counts as yours.
        filled={(r) => Boolean(r.years.trim() || r.last || r.material.trim())}
        save={(row) => said("save_record", systemInput(row, today))}
      >
        {(r, set) => (
          <Box title={r.name || "Item"}>
            <Grid>
              <Text label="Name" value={r.name} onChange={(name) => set({ name })} />
              <Text label="About how many years old" value={r.years} onChange={(years) => set({ years })} {...AGE} />
              {r.template === "roof" ? <Text wide label="What it is made of" value={r.material} onChange={(material) => set({ material })} /> : null}
              {last ? <When wide label={last} start="month" max={today} value={r.last} onChange={(v) => set({ last: v })} /> : null}
            </Grid>
          </Box>
        )}
      </Rows>
    </>
  );
}

function NewVehicles({ today }: { today: string }) {
  const blank: NewVehicle = { year: "", make: "", model: "", miles: "", oil: "", expires: "", every: "1" };
  return (
    <Rows start={[blank]} another={blank} anotherText="Add another vehicle" noun={["vehicle", "vehicles"]}
      filled={(r) => Boolean(r.make.trim() || r.model.trim())}
      save={(row) => said("save_record", vehicleInput(row))}
    >
      {(r, set) => (
        <Box title="Vehicle">
          <Grid>
            <Text label="Year" value={r.year} onChange={(year) => set({ year })} inputMode="numeric" pattern="(19|20)[0-9]{2}" title="Four numbers" />
            <Text label="Make" value={r.make} onChange={(make) => set({ make })} maxLength={60} />
            <Text label="Model" value={r.model} onChange={(model) => set({ model })} maxLength={60} />
            <Text label="Miles today" value={r.miles} onChange={(miles) => set({ miles })} inputMode="numeric" pattern="[0-9, ]*" title="Numbers only" />
            <When wide label="Oil last changed" start="month" max={today} value={r.oil} onChange={(oil) => set({ oil })} />
            <When wide label="Registration runs out" start="month" value={r.expires} onChange={(expires) => set({ expires })} />
            <Text label="Renews every (years)" value={r.every} onChange={(every) => set({ every })} {...AGE} />
          </Grid>
        </Box>
      )}
    </Rows>
  );
}

/** One row for each vehicle already saved. */
function PerVehicle({ cars, question, today }: { cars: BookSummary[]; question: "oil" | "registration"; today: string }) {
  if (!cars.length) return <p className="pt-2 text-sm text-muted-foreground">Add a vehicle first, above.</p>;
  return (
    <Rows key={cars.map((c) => c.id).join()} start={cars.map((c) => ({ id: c.id, name: c.name, date: "", every: "1" }))} noun={["date", "dates"]}
      filled={(r) => Boolean(r.date)}
      save={(r) => said("save_routine", { assetId: r.id, ...(question === "oil" ? oilRoutine(r.date) : registrationRoutine(r.date, r.every)) })}
    >
      {(r, set) => (
        <Box title={r.name}>
          <Grid>
            <When wide label={question === "oil" ? "Oil last changed" : "Registration runs out"} start="month" {...(question === "oil" && { max: today })} value={r.date} onChange={(date) => set({ date })} />
            {question === "registration" ? <Text label="Renews every (years)" value={r.every} onChange={(every) => set({ every })} {...AGE} /> : null}
          </Grid>
        </Box>
      )}
    </Rows>
  );
}

function Repairs({ items, today }: { items: BookSummary[]; today: string }) {
  if (!items.length) return <p className="pt-2 text-sm text-muted-foreground">Add your appliances first, above.</p>;
  const blank = { id: "", note: "", date: "" };
  return (
    <Rows start={[blank]} another={blank} anotherText="Add another repair" noun={["repair", "repairs"]}
      filled={(r) => Boolean(r.id && r.note.trim() && r.date)}
      save={(r) => said("log_work", { assetId: r.id, note: r.note.trim(), happenedOn: r.date })}
    >
      {(r, set) => (
        <Grid>
          <label className="min-w-0">Which appliance
            <select className={field} value={r.id} onChange={(e) => set({ id: e.target.value })}>
              <option value="">Choose one</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </label>
          <Text label="What was done" value={r.note} onChange={(note) => set({ note })} maxLength={1000} />
          <When wide label="When" start="year" max={today} value={r.date} onChange={(date) => set({ date })} />
        </Grid>
      )}
    </Rows>
  );
}

function Yard({ question, data }: { question: "trees" | "pest_plans"; data: BindersView }) {
  const blank = (template: YardRow["template"], name: string): YardRow => ({ template, name, detail: "", vendorId: "", last: "" });
  const start = question === "trees" ? [blank("yard", "Yard")] : [blank("pests", "Pest control"), blank("termites", "Termite protection")];
  return (
    <Rows start={start} noun={["item", "items"]} filled={(r) => Boolean(r.detail.trim() || r.vendorId || r.last)} save={(row) => said("save_record", yardInput(row))}>
      {(r, set) => (
        <Box title={r.name}>
          <Grid>
            <Text wide label={r.template === "yard" ? "Trees, beds and what gets done" : "How it renews, such as monthly by itself"} value={r.detail} onChange={(detail) => set({ detail })} maxLength={500} />
            <label className="min-w-0">Who looks after it
              <select className={field} value={r.vendorId} onChange={(e) => set({ vendorId: e.target.value })}>
                <option value="">None</option>
                {data.vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </label>
            <When wide label={r.template === "yard" ? "Last trimmed" : "Last visit"} start="month" max={data.today} value={r.last} onChange={(last) => set({ last })} />
          </Grid>
        </Box>
      )}
    </Rows>
  );
}

function Waiting() {
  const blank = { title: "", notes: "" };
  return (
    <>
      <Rows start={[blank]} another={blank} anotherText="Add another job" noun={["job", "jobs"]}
        filled={(r) => Boolean(r.title.trim())}
        save={(r) => said("open_ticket", { title: r.title.trim(), ...(r.notes.trim() && { notes: r.notes.trim() }) })}
      >
        {(r, set) => (
          <Grid>
            <Text label="What is waiting" value={r.title} onChange={(title) => set({ title })} maxLength={150} />
            <Text label="Notes (optional)" value={r.notes} onChange={(notes) => set({ notes })} maxLength={2000} />
          </Grid>
        )}
      </Rows>
      <p className="pt-2 text-sm text-muted-foreground">Each one opens a ticket. To give it a day, <Link to="/calendar" className="text-foreground underline">book it on the calendar</Link>.</p>
    </>
  );
}

function Warranty({ data }: { data: BindersView }) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const client = useQueryClient();
  const plan = data.homePlans.find((p) => !p.ended) ?? data.homePlans[0];
  return (
    <div className="space-y-2 pt-3">
      {note ? <p aria-live="polite" className="text-sm">{note}</p> : null}
      {editing ? <HomePlanForm plan={plan} records={data.records} onSaved={(words) => { setEditing(false); setNote(words); void client.invalidateQueries({ queryKey: ["household"] }); }} onClose={() => setEditing(false)} /> : (
        <>
          {plan ? <HomePlanCard plan={plan} count={data.records.filter((r) => r.homePlanId === plan.id).length} /> : null}
          <Button size="sm" variant="outline" onClick={() => { setNote(""); setEditing(true); }}>{plan ? "Choose what it covers, or edit" : "Add the home warranty"}</Button>
        </>
      )}
    </div>
  );
}

function Appliances({ data }: { data: BindersView }) {
  // A new form after each save, so it shows what is in the binder now.
  const [round, setRound] = useState(0);
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(true);
  return (
    <div className="pt-3">
      {note ? <p aria-live="polite" className="pb-2 text-sm">{note}</p> : null}
      {open ? <AppliancesForm key={round} data={data} onSaved={(words) => { setNote(words); setRound((n) => n + 1); }} onClose={() => setOpen(false)} /> : <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Add appliances</Button>}
    </div>
  );
}

function Regular({ data }: { data: BindersView }) {
  if (!data.vendors.length) return <p className="pt-2 text-sm text-muted-foreground">Add the company first, under <Link to="/setup?group=people" className="text-foreground underline">People you call</Link>.</p>;
  return (
    <>
      <p className="pt-2 text-sm text-muted-foreground">Add each one under its company. Estate OS doesn't pay anything.</p>
      <ul className="divide-y divide-border">
        {data.vendors.map((v) => <li key={v.id} className="py-2"><p className="break-words font-medium">{v.name}</p><Services vendor={v} canEdit={data.canEdit} /></li>)}
      </ul>
    </>
  );
}

/** Undefined where one form answers it under another question. */
export function questionForm(key: string, data: BindersView): ReactNode {
  const cars = data.records.filter((r) => r.type === "vehicle" && r.meter === "miles");
  if (key in TRADES) return <Companies question={key} />;
  if (key in SYSTEMS) return <Systems question={key} today={data.today} />;
  switch (key) {
    case "vehicles": return <NewVehicles today={data.today} />;
    case "oil": case "registration": return <PerVehicle cars={cars} question={key} today={data.today} />;
    case "appliances": return <Appliances data={data} />;
    case "repairs": return <Repairs items={data.records.filter((r) => r.type === "appliance")} today={data.today} />;
    case "warranty": return <Warranty data={data} />;
    case "covered": return data.homePlans.length ? <p className="pt-2 text-sm text-muted-foreground">Choose them in the home warranty, above.</p> : <p className="pt-2 text-sm text-muted-foreground">Add the home warranty first, above.</p>;
    case "trees": case "pest_plans": return <Yard question={key} data={data} />;
    case "regular": return <Regular data={data} />;
    case "waiting": return <Waiting />;
    default: return undefined;
  }
}
