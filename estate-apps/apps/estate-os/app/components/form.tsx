// The pieces every form on the household's pages is made of.
import { useEffect, useRef, useState, type ReactNode } from "react";

import { askHousehold } from "@/lib/household";

export type Saved = (said: string, date?: string) => void;

export const field = "h-10 w-full min-w-0 rounded-md border border-border bg-background px-3 text-foreground";

/** Opens where the person is looking, even when they pressed something far down the page. */
export function Panel({ title, children }: { title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section aria-label={title} className="mb-4 max-w-xl rounded-lg border border-border p-4">
      <h2 ref={heading} tabIndex={-1} className="scroll-mt-20 break-words font-semibold outline-none">{title}</h2>
      {children}
    </section>
  );
}

export function useSave(onSaved: Saved) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const save = async (name: string, input: unknown, date?: string, stays = false) => {
    setBusy(true);
    setProblem("");
    try {
      onSaved((await askHousehold<{ said: string }>(name, input)).said, date);
      if (stays) setBusy(false);
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  };
  return { busy, problem, save };
}

export function Pick({ label, value, onChange, items }: { label: string; value: string; onChange: (id: string) => void; items: { id: string; name: string }[] | undefined }) {
  return (
    <label>{label}
      <select className={field} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">None</option>
        {items?.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
      </select>
    </label>
  );
}
