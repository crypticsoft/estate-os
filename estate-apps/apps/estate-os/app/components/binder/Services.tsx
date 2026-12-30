// What a company does or charges for regularly, on its card. A note with a next date; nothing is paid from here.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { field, useSave } from "@/components/form";
import { Button } from "@/components/ui/button";
import { money, toCents } from "@/lib/binder";
import type { Service, Vendor } from "@/lib/household";
import { howOften } from "@/lib/services";
import { date } from "@/lib/when";

export function Services({ vendor, canEdit }: { vendor: Vendor; canEdit: boolean }) {
  const [editing, setEditing] = useState<{ service?: Service }>();
  const client = useQueryClient();
  const { busy, problem, save } = useSave(() => {
    setEditing(undefined);
    void client.invalidateQueries({ queryKey: ["household"] });
  });
  const lines = vendor.services ?? [];
  return (
    <div className="pt-1">
      {lines.length ? (
        <ul aria-label={`Regular services from ${vendor.name}`}>
          {lines.map((s) => (
            <li key={s.id} className="flex items-start gap-2 text-sm">
              <p className="me-auto min-w-0 break-words py-1.5">{[s.description, howOften(s.every, s.unit), s.feeCents !== null && money(s.feeCents), s.nextDue && `next ${date(s.nextDue)}`].filter(Boolean).join(" · ")}</p>
              {canEdit ? <Button size="sm" variant="ghost" aria-label={`Edit ${s.description}`} onClick={() => setEditing({ service: s })}>Edit</Button> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {editing ? (
        <form
          key={editing.service?.id ?? "new"}
          aria-label="Regular service"
          className="grid gap-2 py-2 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const t = (name: string) => String(form.get(name) ?? "").trim();
            void save("save_service", { serviceId: editing.service?.id, vendorId: vendor.id, description: t("description"), every: Number(t("every")), unit: t("unit"), feeCents: toCents(t("fee")), nextDue: t("nextDue") || undefined });
          }}
        >
          <ServiceFields service={editing.service} />
          {problem ? <p role="alert" className="text-sm text-destructive sm:col-span-2">{problem}</p> : null}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" size="sm" disabled={busy}>Save</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(undefined)}>Cancel</Button>
            {editing.service ? <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void save("remove_service", { serviceId: editing.service!.id })}>Remove</Button> : null}
          </div>
        </form>
      ) : canEdit ? <Button size="sm" variant="ghost" className="-ms-3" aria-label={`Add a regular service for ${vendor.name}`} onClick={() => setEditing({})}>Add a regular service</Button> : null}
    </div>
  );
}

export function ServiceFields({ service: s }: { service?: Service | undefined }) {
  return (
    <>
      <label className="min-w-0 sm:col-span-2">What they do or charge for<input className={field} name="description" required maxLength={150} autoComplete="off" defaultValue={s?.description} placeholder="Pest spray" /></label>
      <label className="min-w-0">Every<input className={field} name="every" required inputMode="numeric" pattern="[1-9][0-9]{0,2}" title="A whole number" autoComplete="off" defaultValue={s?.every ?? 1} /></label>
      <label className="min-w-0">Weeks, months or years
        <select className={field} name="unit" defaultValue={s?.unit ?? "month"}>
          <option value="week">Weeks</option>
          <option value="month">Months</option>
          <option value="year">Years</option>
        </select>
      </label>
      <label className="min-w-0">Fee each time (optional)<input className={field} name="fee" inputMode="decimal" pattern="\$?[0-9, ]*\.?[0-9]{0,2}" title="An amount, such as 95.00" placeholder="0.00" autoComplete="off" defaultValue={s?.feeCents == null ? "" : (s.feeCents / 100).toFixed(2)} /></label>
      <label className="min-w-0">Next date (optional)<input className={field} name="nextDue" type="date" defaultValue={s?.nextDue ?? ""} /></label>
    </>
  );
}
