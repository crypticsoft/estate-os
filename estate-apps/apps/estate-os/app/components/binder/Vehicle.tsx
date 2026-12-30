// The top of a vehicle's page: its picture and make, then the facts people reach for first.
import { appPath } from "@agent-native/core/client/api-path";
import { IconAlertTriangle, IconCar, IconChevronDown, IconChevronUp, IconGauge, IconPencil, IconPhoto } from "@tabler/icons-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { Files } from "@/components/binder/Files";
import { kind } from "@/components/binder/Records";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { date, due } from "@/lib/binder";
import { askHousehold, useHousehold, type BinderView, type FilesView } from "@/lib/household";
import { cn } from "@/lib/utils";

const MOST_BYTES = 10 * 1024 * 1024;
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A picture from public/local, or what to show when there isn't one. */
function Local({ path, className, fallback }: { path: string; className: string; fallback: ReactNode }) {
  const [missing, setMissing] = useState<string>();
  const img = (el: HTMLImageElement | null) => { if (el?.complete && !el.naturalWidth) setMissing(path); };
  return missing === path ? fallback : <img ref={img} src={appPath(path)} alt="" className={className} onError={() => setMissing(path)} />;
}

/** The newest picture kept with this record, if files are kept at all. */
function usePhoto(recordId: string) {
  const { data } = useHousehold<FilesView>("view_files");
  const file = data?.files.filter((f) => f.recordType === "asset" && f.recordId === recordId && f.mime.startsWith("image/")).slice(-1)[0];
  const opened = useQuery({ queryKey: ["household", "open_file", file?.id], queryFn: () => askHousehold<{ mime: string; data: string }>("open_file", { fileId: file!.id }), enabled: Boolean(file), staleTime: Infinity });
  return { url: opened.data ? `data:${opened.data.mime};base64,${opened.data.data}` : undefined, canAttach: Boolean(data?.canAttach) };
}

export function VehicleHero({ view: { record: v, canEdit }, onMileage, onEdit }: { view: BinderView; onMileage: () => void; onEdit: () => void }) {
  const [open, setOpen] = useState(true);
  const [problem, setProblem] = useState("");
  const client = useQueryClient();
  const { url, canAttach } = usePhoto(v.id);
  const make = slug(v.make ?? "");
  const add = async (file: File) => {
    setProblem("");
    try {
      if (file.size > MOST_BYTES) throw new Error("Pictures can be up to 10 MB.");
      const data = await new Promise<string>((done, fail) => {
        const reader = new FileReader();
        reader.onload = () => done(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => fail(new Error("That picture couldn't be read."));
        reader.readAsDataURL(file);
      });
      await askHousehold("add_file", { recordType: "asset", recordId: v.id, name: file.name.slice(-200), data });
      await client.invalidateQueries({ queryKey: ["household", "view_files"] });
    } catch (e) {
      setProblem((e as Error).message);
    }
  };
  const car = <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-background/60"><IconCar className="size-6" aria-hidden /></span>;
  const photo = <Local path={`/local/vehicles/${slug(v.name)}.jpg`} className={PHOTO} fallback={<div className="relative flex size-full flex-col items-center justify-center gap-1 text-neutral-400"><IconCar className="size-16" stroke={1} aria-hidden /><p className="text-sm">No picture yet</p></div>} />;
  // A car cut out of its background (.png) stands whole on the wallpaper. A plain photo (.jpg) fills it.
  const picture = <Local path={`/local/vehicles/${slug(v.name)}.png`} className="relative mx-auto h-full max-w-full object-contain object-bottom px-3 pt-6 drop-shadow-[0_14px_12px_rgb(0_0_0/0.6)]" fallback={photo} />;
  return (
    <div className="relative mb-6 mt-2">
      <section aria-label={v.name} className="overflow-hidden rounded-xl border border-border bg-card shadow-lg shadow-black/20">
        {/* A folder tab: the name sits on the raised part, and the buttons in the step beside it. */}
        <div className="flex flex-col sm:flex-row sm:items-stretch">
          <div className={cn("flex min-w-0 items-center gap-3 py-3.5 ps-4 pe-2 sm:min-w-72", TAB)}>
            {make ? <Local path={`/local/makes/${make}.png`} className="size-11 shrink-0 rounded-full object-cover shadow-md shadow-black/40 ring-1 ring-white/15" fallback={car} /> : car}
            <div className="min-w-0">
              <h2 className="break-words text-xl font-semibold leading-tight tracking-tight">{v.name}</h2>
              <p className="text-sm text-muted-foreground">{[kind(v), v.zone].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <svg className="hidden w-14 shrink-0 self-stretch text-neutral-100 sm:block dark:text-neutral-800" viewBox="0 0 56 72" preserveAspectRatio="none" aria-hidden>
            <path d="M0 0C15 0 20 7 26 23L34 46C39 59 44 62 56 62V72H0Z" fill="currentColor" />
            <path d="M0 .5C15 .5 20 7 26 23L34 46C39 59 44 62 56 62" fill="none" stroke="currentColor" className="text-neutral-300 dark:text-neutral-700" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-1 flex-wrap items-center justify-end gap-2 px-3 py-2">
              <Button size="sm" onClick={onMileage}><IconGauge className="size-4" aria-hidden />{v.meter === "hours" ? "Update engine hours" : "Update mileage"}</Button>
              {canEdit ? <Button size="sm" onClick={onEdit}><IconPencil className="size-4" aria-hidden />Edit details</Button> : null}
              {canAttach ? (
                <label className={cn("inline-flex h-8 cursor-pointer items-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground focus-within:outline")}>
                  <IconPhoto className="size-4" aria-hidden />{url ? "Change picture" : "Add picture"}
                  <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void add(file); }} />
                </label>
              ) : null}
            </div>
            <div className={cn("hidden h-2.5 border-t border-neutral-300 sm:block dark:border-neutral-700", TAB)} />
          </div>
        </div>
        {open ? (
          <div className="relative h-44 overflow-hidden bg-neutral-900 sm:h-60">
            {/* This vehicle's own wallpaper, else the drawn one. */}
            <Local path={`/local/vehicles/${slug(v.name)}-wallpaper.jpg`} className="absolute inset-0 size-full object-cover object-bottom max-sm:object-center" fallback={<Road />} />
            {url ? <img src={url} alt={v.name} className={PHOTO} /> : picture}
          </div>
        ) : null}
        {problem ? <p role="alert" className="px-4 py-2 text-sm text-destructive">{problem}</p> : null}
      </section>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="absolute bottom-0 left-1/2 inline-flex h-7 -translate-x-1/2 translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-neutral-100 px-3 text-xs font-medium shadow-md dark:bg-neutral-800">
        {open ? "Collapse view" : "Show picture"}{open ? <IconChevronUp className="size-3.5" aria-hidden /> : <IconChevronDown className="size-3.5" aria-hidden />}
      </button>
    </div>
  );
}

const TAB = "bg-neutral-100 dark:bg-neutral-800";
const SOFT = "bg-neutral-50 dark:bg-neutral-800/70";
// Fades into the wallpaper at both ends, so a picture narrower than the page doesn't end in a hard edge.
const PHOTO = "relative mx-auto h-full max-w-full object-cover max-sm:object-contain [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]";

/** The wallpaper behind a vehicle: a dark wall and a road. */
function Road() {
  return (
    <div className="absolute inset-0" aria-hidden>
      <div className="absolute inset-x-0 top-0 h-[62%] bg-[repeating-linear-gradient(90deg,transparent_0_9rem,rgb(0_0_0/0.35)_9rem_9.1rem),linear-gradient(to_bottom,#1d1e1f,#2b2c2d)]" />
      <div className="absolute inset-x-0 bottom-0 h-[38%] border-t border-white/10 bg-linear-to-b from-[#38393a] to-[#171818]" />
      <div className="absolute inset-x-[-5%] bottom-[9%] h-0.5 -rotate-1 bg-[repeating-linear-gradient(90deg,rgb(255_255_255/0.45)_0_7rem,transparent_7rem_11rem)]" />
    </div>
  );
}

function Tile({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-neutral-50 px-3.5 py-2.5 shadow-inner shadow-black/5 dark:bg-neutral-800/40">
      <dt className="text-sm font-medium">{name}</dt>
      <dd className="break-words text-sm text-muted-foreground">{children}</dd>
    </div>
  );
}

const arc = (r: number, from: number, to: number) => {
  const at = (deg: number) => `${80 + r * Math.cos((deg * Math.PI) / 180)} ${78 + r * Math.sin((deg * Math.PI) / 180)}`;
  return `M${at(from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to)}`;
};
const TICKS = Array.from({ length: 13 }, (_, i) => 150 + i * 20);

/** The reading inside an open ring. The ring is only decoration: it doesn't measure anything. */
function Gauge({ value, unit, on }: { value: number | null; unit: string; on: string | null }) {
  return (
    <div className="mx-auto w-48 shrink-0 text-center">
      <div className="relative">
        <svg viewBox="0 0 160 126" className="w-full" fill="none" aria-hidden>
          <path d={arc(72, 150, 390)} className="stroke-neutral-300 dark:stroke-neutral-700" strokeWidth="4" strokeLinecap="round" />
          <path d={arc(64, 150, 390)} className="stroke-neutral-200 dark:stroke-neutral-800" strokeWidth="7" strokeLinecap="round" />
          <path d={arc(68, 150, 315)} className="stroke-orange-500 dark:stroke-orange-400 drop-shadow-[0_0_5px_rgb(251_146_60/0.7)]" strokeWidth="4" strokeLinecap="round" />
          {TICKS.map((deg) => <path key={deg} d={`M${80 + 58 * Math.cos((deg * Math.PI) / 180)} ${78 + 58 * Math.sin((deg * Math.PI) / 180)}L${80 + 51 * Math.cos((deg * Math.PI) / 180)} ${78 + 51 * Math.sin((deg * Math.PI) / 180)}`} className={deg <= 310 ? "stroke-orange-500 dark:stroke-orange-400" : "stroke-neutral-400 dark:stroke-neutral-600"} strokeWidth="2" strokeLinecap="round" />)}
          <path d={arc(68, 312, 318)} className="stroke-orange-200" strokeWidth="9" />
        </svg>
        <p className="absolute inset-x-0 top-[47%] leading-tight">
          <span className={cn("block font-bold tabular-nums tracking-tight", value === null ? "text-base" : "text-2xl")}>{value === null ? "Not recorded" : value.toLocaleString("en-US")}</span>
          <span className="block text-[11px] font-medium uppercase tracking-widest text-muted-foreground">{unit}</span>
        </p>
      </div>
      {on ? <p className="text-xs text-muted-foreground">Read {on}</p> : null}
    </div>
  );
}

export function VehicleDetails({ view: { record: v, vendors, otherPapers, routines } }: { view: BinderView }) {
  const [open, setOpen] = useState(true);
  const hours = v.meter === "hours";
  const paper = otherPapers.find((p) => p.type === "registration");
  const late = routines.find((r) => r.status === "overdue" && /registration/i.test(r.title));
  const flag = late ? `Overdue ${due(late)}` : paper?.ended ? "Ended" : "";
  const registration = paper ? (paper.expiresOn ? `${paper.ended ? "Ended" : "Due"} ${date(paper.expiresOn, paper.expiresOnPrecision)}` : paper.title) : "Not recorded";
  const specs = Object.entries(v.specs);
  const blank = v.missing.filter((label) => !(label in v.specs) && !["VIN", "Mileage", "Engine hours", "License plate", "Registration", "Bought on", "Usual shop", "Usual company"].includes(label));
  const or = (value: string | null | undefined) => value || "Not recorded";
  return (
    <Card className="rounded-xl p-4" role="region" aria-label="Details">
      <div className="flex items-center gap-2">
        <h2 className="me-auto font-semibold">Details</h2>
        <Button size="sm" variant="outline" className={SOFT} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Collapse details" : "Show details"}{open ? <IconChevronUp className="size-4" aria-hidden /> : <IconChevronDown className="size-4" aria-hidden />}
        </Button>
      </div>
      {open ? (
        <div className="flex flex-col gap-4 pt-3 sm:flex-row sm:items-center">
          <Gauge value={v.mileage} unit={hours ? "Engine hours" : "Mileage"} on={v.mileage !== null && v.mileageOn ? date(v.mileageOn, v.mileageOnPrecision) : null} />
          <div className="min-w-0 flex-1">
            <dl className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-2.5">
              {hours && v.serialNumber ? <Tile name="Serial number">{v.serialNumber}</Tile> : null}
              <Tile name={hours ? "Hull ID or VIN" : "VIN"}>{or(v.vin)}</Tile>
              <Tile name={hours ? "Registration number" : "License plate"}>{or(v.plate)}</Tile>
              <Tile name="Registration">
                {registration}
                {flag ? <span className="ms-2 inline-flex items-center gap-1 rounded bg-orange-500/15 px-1.5 py-0.5 text-xs font-semibold text-orange-700 dark:text-orange-400">{flag}<IconAlertTriangle className="size-3.5" aria-hidden /></span> : null}
              </Tile>
              <Tile name="Bought on">{or(v.installedOn && date(v.installedOn, v.installedOnPrecision))}</Tile>
              <Tile name="Usual shop">{or(vendors.find((x) => x.id === v.vendorId)?.name)}</Tile>
              {specs.map(([name, value]) => <Tile key={name} name={name}>{value}</Tile>)}
              {blank.length ? <Tile name="Specs & care">{blank.join(", ")} · Not filled</Tile> : null}
            </dl>
          </div>
        </div>
      ) : null}
      <div className="pt-3 empty:hidden"><Files recordType="asset" recordId={v.id} of={v.name} /></div>
    </Card>
  );
}
