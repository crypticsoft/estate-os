// A date that can be an exact day, a month, a year or "about" a year, because people often remember no more.
import { useState } from "react";

import { field } from "@/components/form";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const KINDS = [["day", "Exact day"], ["month", "Month"], ["year", "Year"], ["about", "About a year"]] as const;
type Kind = (typeof KINDS)[number][0];
const kindOf = (v: string): Kind => (v.startsWith("~") ? "about" : v.length === 4 ? "year" : v.length === 7 ? "month" : "day");

/**
 * Holds "2026-11-14", "2026-11", "2022", "~2022" or "". The form reads it by `name`; `onChange` hears it too.
 * `max` is the latest day that can be picked.
 */
export function When({ label, name, value, onChange, required, max, wide, start = "day" }: { label: string; name?: string; value?: string | undefined; onChange?: (value: string) => void; required?: boolean; max?: string; wide?: boolean; start?: Kind }) {
  const [kind, setKind] = useState<Kind>(value ? kindOf(value) : start);
  const [day, setDay] = useState(value && kindOf(value) === "day" ? value : "");
  const [month, setMonth] = useState(value && kindOf(value) === "month" ? value.slice(5) : "");
  const [year, setYear] = useState(value ? value.replace("~", "").slice(0, 4) : "");
  const read = (k: Kind, d: string, m: string, y: string) => {
    if (k === "day") return d;
    if (!/^(19|20)\d\d$/.test(y)) return "";
    return k === "month" ? (m ? `${y}-${m}` : "") : k === "about" ? `~${y}` : y;
  };
  const change = (next: { kind?: Kind; day?: string; month?: string; year?: string }) => {
    const [k, d, m, y] = [next.kind ?? kind, next.day ?? day, next.month ?? month, next.year ?? year];
    setKind(k);
    setDay(d);
    setMonth(m);
    setYear(y);
    onChange?.(read(k, d, m, y));
  };
  // A value set from outside, such as a date worked out from the interval, replaces what is showing.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value !== undefined && value !== read(kind, day, month, year)) {
      if (value) setKind(kindOf(value));
      setDay(value && kindOf(value) === "day" ? value : "");
      setMonth(value && kindOf(value) === "month" ? value.slice(5) : "");
      setYear(value.replace("~", "").slice(0, 4));
    }
  }
  // One part filled in means the person meant to give a date, so ask for the rest.
  const started = kind === "month" ? Boolean(month || year) : Boolean(year);
  const box = `${field} flex-1`;
  return (
    <fieldset className={wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>
      <legend>{label}</legend>
      <div className="flex flex-wrap gap-2">
        <select className={`${field} w-auto`} aria-label={`${label}: how exactly`} value={kind} onChange={(e) => change({ kind: e.target.value as Kind })}>
          {KINDS.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
        {kind === "day" ? <input className={`${box} min-w-36`} type="date" aria-label={label} required={required} max={max} value={day} onChange={(e) => change({ day: e.target.value })} /> : null}
        {kind === "month" ? (
          <select className={`${box} min-w-28`} aria-label={`${label}: month`} required={required || started} value={month} onChange={(e) => change({ month: e.target.value })}>
            <option value="">Month</option>
            {MONTHS.map((text, i) => <option key={text} value={String(i + 1).padStart(2, "0")}>{text}</option>)}
          </select>
        ) : null}
        {kind !== "day" ? <input className={`${box} min-w-20`} aria-label={`${label}: year`} placeholder="Year" inputMode="numeric" pattern="(19|20)[0-9]{2}" title="Four numbers, such as 2022" required={required || started} value={year} onChange={(e) => change({ year: e.target.value.trim() })} /> : null}
      </div>
      {name ? <input type="hidden" name={name} value={read(kind, day, month, year)} /> : null}
    </fieldset>
  );
}
