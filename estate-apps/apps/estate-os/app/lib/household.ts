// The household service holds every record. The app's own server passes these requests on.
import { appPath } from "@agent-native/core/client/api-path";
import { useQuery } from "@tanstack/react-query";

import type { Precision } from "./when";

/** Minutes after midnight on the household's clock. The browser's own time zone is never used. */
export type Piece = { date: string; from: number; to: number };
export type Visit = { id: string; title: string; vendor: string | null; asset: string | null; done: boolean; pieces: Piece[] };
export type Due = { id: string; title: string; date: string; kind: "ticket" | "renewal" };
export type CalendarView = { home: string; canBook: boolean; timeZone: string; now: string; visits: Visit[]; busy: { id: string; pieces: Piece[] }[]; due: Due[] };

export type Bookable = { tickets: { id: string; title: string; dueOn: string | null }[]; vendors: { id: string; name: string }[]; assets: { id: string; name: string }[] };
export type VisitCheck = { problem?: string; warnings: string[] };

type Message = { id: string; address: string; vendor: string | null; ticket: string | null; subject: string; body: string; at: string };
export type Email = Message & { knownSender: boolean; paymentWarning: boolean; details: { summary: string; proposedDate: string | null; amount: string | null } | null; visits: { id: string; title: string; past: boolean; at: string }[] };
export type Draft = Message & { reason: string | null; problem: string | null; version: string };
export type SentMail = { id: string; subject: string; address: string; vendor: string | null; at: string };
export type InboxView = { homeId: string; home: string; canApprove: boolean; mail: { address: string; checkedAt: string | null; problem: string | null } | null; vendors: { id: string; name: string; email: string | null }[]; unsure: Message[]; sent: SentMail[]; emails: Email[]; drafts: Draft[] };

export type BookType = "vehicle" | "appliance" | "system" | "area" | "other";
/** Anything the binder keeps a record of. Mileage, plate and year are for vehicles. */
type BookBase = { id: string; type: BookType; name: string; zone: string | null; homePlanId: string | null; year: number | null; make: string | null; model: string | null; plate: string | null; mileage: number | null; meter: Meter };
export type Meter = "miles" | "hours";
export type Routine = { unit?: Meter; id: string; title: string; days: number | null; yearly: boolean; forWarranty: boolean; everyMiles: number | null; nextDue: string; nextDuePrecision?: Precision | null; nextDueMiles: number | null; status: "overdue" | "soon" | "later" };
export type LogEntry = { unit?: Meter; id: string; type: string; happenedOn: string; happenedOnPrecision?: Precision | null; note: string; costCents: number | null; mileage: number | null; pressurePsi: number | null; tdsPpm: number | null; vendor: string | null };
export type Paper = { unit?: Meter; id: string; type: string; title: string; covers: string | null; entryId: string | null; expiresOn: string | null; expiresOnPrecision?: Precision | null; expiresMiles: number | null; vendor: string | null; ended: boolean };
export type HomePlan = { id: string; title: string; company: string; person?: string; phone?: string; email?: string; policyNumber?: string; claimFeeCents?: number; covers: string | null; expiresOn: string | null; expiresOnPrecision?: Precision | null; ended: boolean };
export type TemplateRoutine = { title: string; days?: number; season?: string; everyMiles?: number };
/** What to ask for when adding this kind of thing. Suggestions only. */
export type Template = { meter?: Meter; key: string; name: string; type: BookType; title: string; fields: { label: string; hint?: string; options?: string[] }[]; routines: TemplateRoutine[] };
export type BookSummary = BookBase & { missing: string[]; next: Routine | null; template: string; vin: string | null; serialNumber: string | null; installedOn: string | null; installedOnPrecision?: Precision | null; flag: "urgent" | "expired" | null };
export type BindersView = { home: string; canEdit: boolean; today: string; homePlans: HomePlan[]; templates: Template[]; records: BookSummary[]; vendors: Vendor[] };
export type FileRow = { id: string; recordType: "asset" | "entry" | "plan" | "vendor"; recordId: string; name: string; mime: string; size: number };
export type FilesView = { canAttach: boolean; canRemove: boolean; keptIn: "local" | "r2" | null; files: FileRow[] };
export type Service = { id: string; vendorId: string; description: string; every: number; unit: "week" | "month" | "year"; feeCents: number | null; nextDue: string | null };
export type Vendor = { id: string; name: string; trade: string; contact: string | null; phone: string | null; email: string | null; notes: string | null; services: Service[] };
export type CategoryView = {
  total: number; spentCents: number; spentThisYearCents: number;
  log: (Omit<LogEntry, "type"> & { assetId: string; item: string })[];
  papers: (Omit<Paper, "entryId"> & { assetId: string; item: string })[];
  last: { assetId: string; happenedOn: string; happenedOnPrecision?: Precision | null; note: string }[];
};
export type SetupQuestion = { key: string; count: number; state: "open" | "answered" | "none" | "skipped" };
export type SetupGroup = { key: string; name: string; questions: SetupQuestion[] };
export type SetupView = { home: string; canEdit: boolean; total: number; done: number; fresh: boolean; card: boolean; groups: SetupGroup[] };
export type TodayView = {
  home: string; now: string; today: string;
  waiting: { drafts: number; unsure: number; emails: number };
  visits: (Visit & { over: boolean })[];
  canEdit: boolean;
  services: (Service & { vendor: string; nextDue: string })[];
  jobs: { total: number; overdue: number; list: { id: string; title: string; dueOn: string | null; priority: string }[] };
  mail: { connected: boolean; problem: string | null; latest: { id: string; subject: string; address: string; vendor: string | null; paymentWarning: boolean; waiting: boolean; at: string }[] };
  care: { id: string; assetId: string; item: string; title: string; nextDue: string; nextDuePrecision?: Precision | null; nextDueMiles: number | null; unit?: Meter; status: Routine["status"]; forWarranty: boolean; visitAt: string | null }[];
  ending: { id: string; title: string; type: string; assetId: string | null; item: string | null; expiresOn: string; expiresOnPrecision?: Precision | null; ended: boolean }[];
};
export type Book = BookBase & { missing: string[]; specs: Record<string, string>; vin: string | null; serialNumber: string | null; installedOn: string | null; installedOnPrecision?: Precision | null; vendorId: string | null; mileageOn: string | null; mileageOnPrecision?: Precision | null };
export type Water = { on: string; onPrecision?: Precision | null; pressurePsi: number | null; tdsPpm: number | null };
export type BinderView = { canEdit: boolean; today: string; template: Template; templates: Template[]; record: Book; homePlan: HomePlan | null; water: Water[]; routines: Routine[]; log: LogEntry[]; spentCents: number; warranties: Paper[]; otherPapers: Paper[]; vendors: { id: string; name: string }[] };

export async function askHousehold<T>(name: string, input: unknown = {}): Promise<T> {
  const answer = await fetch(appPath(`/api/household/${name}`), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
  const body = (await answer.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!answer.ok) throw new Error(body.error ?? "The household records can't be reached right now.");
  return body.result as T;
}

/** Refreshes by itself, and right after the Chief of Staff saves something. */
export const useHousehold = <T>(name: string, input: unknown = {}, enabled = true) =>
  useQuery({ queryKey: ["household", name, input], queryFn: () => askHousehold<T>(name, input), enabled, refetchInterval: 15_000, retry: 1 });
