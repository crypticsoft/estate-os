// Several appliances in one go. Each becomes an ordinary item, added and edited like any other.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Guide } from "@/components/binder/Guide";
import { field, Panel, type Saved } from "@/components/form";
import { Button } from "@/components/ui/button";
import { applianceInput, coverInput, inBinder, USUAL_APPLIANCES } from "@/lib/appliances";
import { askHousehold, type BindersView, type HomePlan } from "@/lib/household";

type Row = { key: number; name: string; own?: boolean; on: boolean; make: string; years: string; note?: string | undefined; problem?: string | undefined; id?: string | undefined };
const blank = (key: number, name: string, own = false): Row => ({ key, name, own, on: own, make: "", years: "" });

export function AppliancesForm({ data, onSaved, onClose }: { data: BindersView; onSaved: Saved; onClose: () => void }) {
  // Kept as state, not read from the page on save, so that something else can fill it in later.
  const [rows, setRows] = useState<Row[]>(() => USUAL_APPLIANCES.map((name, i) => blank(i, name)));
  const [covered, setCovered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [guided, setGuided] = useState(false);
  const [problem, setProblem] = useState("");
  const client = useQueryClient();
  const plan: HomePlan | undefined = data.homePlans.find((p) => !p.ended);
  const set = (key: number, change: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const had = (r: Row) => Boolean(r.id) || (!r.own && inBinder(r.name, data.records));
  const waiting = rows.filter((r) => r.on && !had(r) && r.name.trim());
  const saved = rows.filter((r) => r.id);
  // Items that went in before something failed still need their cover.
  const uncovered = covered && plan && saved.length > 0;

  const save = async () => {
    setBusy(true);
    setProblem("");
    const added = saved.map((r) => r.id!);
    let failed = 0;
    for (const row of waiting) {
      try {
        const { id } = await askHousehold<{ id: string }>("save_record", applianceInput(row, data.today));
        added.push(id);
        set(row.key, { id, problem: undefined });
      } catch (e) {
        failed++;
        set(row.key, { problem: (e as Error).message });
      }
    }
    let linked = "";
    if (covered && plan && added.length) {
      try {
        // The plan is saved whole, so start from what the records hold now.
        const now = await askHousehold<BindersView>("view_binders");
        const current = now.homePlans.find((p) => p.id === plan.id);
        if (!current) throw new Error("That home warranty is no longer in the records.");
        await askHousehold("save_home_plan", coverInput(current, now.records, added));
        linked = `, covered by ${current.title}`;
      } catch (e) {
        failed++;
        setProblem(`The appliances are saved, but not marked as covered. ${(e as Error).message}`);
      }
    }
    void client.invalidateQueries({ queryKey: ["household"] });
    if (failed) return setBusy(false);
    onSaved(`Added ${added.length} ${added.length === 1 ? "appliance" : "appliances"}${linked}.`);
  };

  return (
    <Panel title="Add your appliances">
      <p className="pt-1 text-sm text-muted-foreground">Tick what you have and add what you know. Model and serial numbers can be added to each one later.</p>
      <div className="pt-3">
        {guided ? (
          <Guide
            rows={rows.filter((r) => !r.own && !had(r))}
            onHeard={(key, { have, make, years, note }) => set(key, { on: have, make, years, note: note || undefined })}
            onClose={() => setGuided(false)}
          />
        ) : <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setGuided(true)}>Go through them one at a time, by voice or typing</Button>}
      </div>
      <form className="space-y-3 pt-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_6rem] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6rem]">
              {r.own ? (
                <input className={`${field} col-span-2 sm:col-span-1`} aria-label="Name of the appliance" placeholder="What is it?" maxLength={100} value={r.name} disabled={Boolean(r.id)} onChange={(e) => set(r.key, { name: e.target.value })} />
              ) : (
                <label className="col-span-2 flex min-h-10 items-center gap-2 sm:col-span-1">
                  <input type="checkbox" className="size-4 shrink-0" checked={r.on || had(r)} disabled={had(r)} onChange={(e) => set(r.key, { on: e.target.checked })} />
                  <span>{r.name}{had(r) ? <span className="text-sm text-muted-foreground"> · in the binder</span> : null}</span>
                </label>
              )}
              {had(r) ? null : (
                <>
                  <input className={field} aria-label={`${r.name || "Appliance"} brand`} placeholder="Brand" maxLength={60} autoComplete="off" value={r.make} onChange={(e) => set(r.key, { make: e.target.value, on: true })} />
                  <input className={field} aria-label={`${r.name || "Appliance"}, about how many years old`} placeholder="Years old" inputMode="numeric" pattern="[0-9]{1,2}" title="A whole number of years" autoComplete="off" value={r.years} onChange={(e) => set(r.key, { years: e.target.value, on: true })} />
                </>
              )}
              {r.note !== undefined && !had(r) ? <input className={`${field} col-span-full`} aria-label={`${r.name} note`} maxLength={200} value={r.note} onChange={(e) => set(r.key, { note: e.target.value })} /> : null}
              {r.problem ? <p role="alert" className="col-span-full text-sm text-destructive">{r.problem}</p> : null}
            </li>
          ))}
        </ul>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setRows((all) => [...all, blank(all.length, "", true)])}>Add something else</Button>
        {plan ? <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-4 shrink-0" checked={covered} onChange={(e) => setCovered(e.target.checked)} />These are covered by {plan.title}</label> : null}
        {problem ? <p role="alert" className="text-destructive">{problem}</p> : null}
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={busy || (!waiting.length && !uncovered)}>{waiting.length ? `Save ${waiting.length} ${waiting.length === 1 ? "appliance" : "appliances"}` : "Save"}</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onClose}>Close</Button>
        </div>
      </form>
    </Panel>
  );
}
