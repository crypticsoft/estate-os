// Photos and PDFs attached to one record. No add button until the records service says files can be kept.
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { askHousehold, useHousehold, type FileRow, type FilesView } from "@/lib/household";

const MOST_BYTES = 10 * 1024 * 1024;
const TYPES = "image/jpeg,image/png,image/webp,application/pdf";

const asText = (file: File) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => fail(new Error("That file couldn't be read."));
    reader.readAsDataURL(file);
  });

export function Files({ recordType, recordId, of }: { recordType: FileRow["recordType"]; recordId: string; of: string }) {
  const { data } = useHousehold<FilesView>("view_files");
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [open, setOpen] = useState<{ id: string; name: string; mime: string; url: string }>();
  useEffect(() => () => { if (open) URL.revokeObjectURL(open.url); }, [open]);
  const files = data?.files.filter((f) => f.recordType === recordType && f.recordId === recordId) ?? [];
  if (!data || (!files.length && !data.canAttach)) return null;

  const work = async (job: () => Promise<unknown>) => {
    setBusy(true);
    setProblem("");
    try {
      await job();
      await client.invalidateQueries({ queryKey: ["household", "view_files"] });
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy(false);
  };
  const add = (file: File) =>
    work(async () => {
      if (file.size > MOST_BYTES) throw new Error("Files can be up to 10 MB.");
      await askHousehold("add_file", { recordType, recordId, name: file.name.slice(-200), data: await asText(file) });
    });
  const view = (id: string) =>
    work(async () => {
      const file = await askHousehold<{ name: string; mime: string; data: string }>("open_file", { fileId: id });
      const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
      setOpen({ id, name: file.name, mime: file.mime, url: URL.createObjectURL(new Blob([bytes], { type: file.mime })) });
    });

  return (
    <div className="min-w-0 text-sm">
      {files.length ? (
        <ul aria-label={`Files for ${of}`}>
          {files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2">
              <span className="me-auto min-w-0 break-all py-1.5">{f.name}</span>
              {open?.id === f.id
                ? <Button size="sm" variant="ghost" onClick={() => setOpen(undefined)}>Close</Button>
                : <Button size="sm" variant="ghost" disabled={busy} aria-label={`View ${f.name}`} onClick={() => void view(f.id)}>View</Button>}
              {data.canRemove ? <Button size="sm" variant="ghost" disabled={busy} aria-label={`Remove ${f.name}`} onClick={() => void work(() => askHousehold("remove_file", { fileId: f.id }))}>Remove</Button> : null}
              {open?.id === f.id ? (
                <div className="w-full pb-2">
                  {open.mime.startsWith("image/") ? <img src={open.url} alt={open.name} className="max-h-96 max-w-full rounded-md" /> : null}
                  <p className="pt-1"><a className="underline" href={open.url} download={open.name}>Save a copy</a></p>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {data.canAttach ? (
        <label className="inline-flex min-h-10 cursor-pointer items-center underline focus-within:outline">
          {busy ? "Working…" : "Add photo or file"}
          <input type="file" className="sr-only" accept={TYPES} disabled={busy} aria-label={`Add photo or file to ${of}`} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void add(file); }} />
        </label>
      ) : null}
      {problem ? <p role="alert" className="text-destructive">{problem}</p> : null}
    </div>
  );
}
