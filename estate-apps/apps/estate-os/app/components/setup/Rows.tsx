// Several of the same thing, one row each, saved together. A row that fails stays, with the reason,
// and the saved ones are not sent again.
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";

/** `from` is the row as it first looked, which it goes back to once saved. */
type Row<R> = R & { key: number; from: R; problem?: string | undefined };

export function Rows<R extends object>({ start, another, anotherText, filled, save, noun, children }: {
  start: R[];
  /** A further empty row, if more can be added. */
  another?: R | undefined;
  anotherText?: string;
  filled: (row: R) => boolean;
  /** Saves one row and says what was saved. */
  save: (row: R) => Promise<string>;
  noun: [string, string];
  children: (row: R, set: (change: Partial<R>) => void) => ReactNode;
}) {
  const next = useRef(start.length);
  const [rows, setRows] = useState<Row<R>[]>(() => start.map((r, key) => ({ ...r, key, from: r })));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string[]>([]);
  const client = useQueryClient();
  const waiting = rows.filter(filled);
  const fresh = (r: R): Row<R> => ({ ...r, key: next.current++, from: r });

  const submit = async () => {
    setBusy(true);
    for (const row of waiting) {
      try {
        const said = await save(row);
        setSaved((all) => [...all, said]);
        // The row starts over, so it can't be sent twice.
        setRows((all) => all.map((r) => (r.key === row.key ? fresh(row.from) : r)));
      } catch (e) {
        setRows((all) => all.map((r) => (r.key === row.key ? { ...r, problem: (e as Error).message } : r)));
      }
    }
    await client.invalidateQueries({ queryKey: ["household"] });
    setBusy(false);
  };

  return (
    <form className="space-y-3 pt-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div aria-live="polite">{saved.map((said, i) => <p key={i} className="text-sm">{said}</p>)}</div>
      <ul className="space-y-3">
        {rows.map((row) => (
          <li key={row.key} className="space-y-2">
            {children(row, (change) => setRows((all) => all.map((r) => (r.key === row.key ? { ...r, ...change } : r))))}
            {row.problem ? <p role="alert" className="text-sm text-destructive">{row.problem}</p> : null}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy || !waiting.length}>{waiting.length ? `Save ${waiting.length} ${noun[waiting.length === 1 ? 0 : 1]}` : "Save"}</Button>
        {another ? <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setRows((all) => [...all, fresh(another)])}>{anotherText ?? "Add another"}</Button> : null}
      </div>
    </form>
  );
}
