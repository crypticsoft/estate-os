// The household's records. Everything lives in its own Postgres schema ("estate"), so it stays
// apart from auth and framework tables, and Supabase's public data API doesn't expose it by default.
import { sql } from "drizzle-orm";
import { PRECISION } from "./approx.ts";
import { type AnyPgColumn, boolean, check, date, index, integer, jsonb, pgSchema, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const estate = pgSchema("estate");

export type HomePlanContact = { company: string; person?: string | undefined; phone?: string | undefined; email?: string | undefined; policyNumber?: string | undefined; claimFeeCents?: number | undefined };

export const TICKET_STATUS = ["new", "open", "waiting_on_vendor", "scheduled", "done", "skipped"] as const;
export const PRIORITY = ["low", "normal", "high", "urgent"] as const;
export const ASSET_TYPE = ["system", "appliance", "vehicle", "area", "other"] as const;
export const RENEWAL_TYPE = ["warranty", "home_warranty", "registration", "insurance", "vendor_insurance", "permit", "membership", "contract"] as const;
export const SCHEDULE_RULE = ["every_n_days", "days_after_completion", "yearly"] as const;

/** How much of the date beside it is real. Empty means the exact day. */
const precision = (name: string) => text(name, { enum: PRECISION });
const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const at = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });

export const households = estate.table("households", {
  id: id(),
  name: text("name").notNull(),
  timeZone: text("time_zone").notNull(),
  intakeAddress: text("intake_address").notNull().unique(),
});

/** Every other table carries these columns. */
const record = () => ({
  id: id(),
  householdId: text("household_id").notNull().references(() => households.id),
  createdBy: text("created_by").notNull(),
  createdAt: at("created_at").notNull().defaultNow(),
  updatedAt: at("updated_at").notNull().defaultNow(),
  archivedAt: at("archived_at"),
});

export const members = estate.table("members", {
  ...record(),
  userId: text("user_id").notNull(),
  role: text("role", { enum: ["manager", "operator"] }).notNull(),
}, (t) => [uniqueIndex("members_one_per_user").on(t.householdId, t.userId)]);

export const vendors = estate.table("vendors", {
  ...record(),
  name: text("name").notNull(),
  trade: text("trade").notNull(),
  /** Who to ask for, and how to reach them. */
  contact: text("contact"),
  phone: text("phone"),
  email: text("email"),
  notes: text("notes"),
}, (t) => [index("vendors_household").on(t.householdId)]);

export const assets = estate.table("assets", {
  ...record(),
  name: text("name").notNull(),
  type: text("type", { enum: ASSET_TYPE }).notNull(),
  zone: text("zone"),
  make: text("make"),
  model: text("model"),
  serialNumber: text("serial_number"),
  /** Vehicles only. */
  vin: text("vin"),
  plate: text("plate"),
  year: integer("year"),
  installedOn: date("installed_on"),
  installedOnPrecision: precision("installed_on_precision"),
  vendorId: text("vendor_id").references(() => vendors.id),
  /** Which intake template it was added with (templates.ts). */
  template: text("template"),
  /** The home warranty plan that covers it, if one does. */
  homePlanId: text("home_plan_id").references((): AnyPgColumn => renewals.id),
  specs: jsonb("specs").$type<Record<string, string>>().notNull().default({}),
}, (t) => [index("assets_household").on(t.householdId)]);

export const renewals = estate.table("renewals", {
  ...record(),
  type: text("type", { enum: RENEWAL_TYPE }).notNull(),
  title: text("title").notNull(),
  assetId: text("asset_id").references(() => assets.id),
  vendorId: text("vendor_id").references(() => vendors.id),
  /** Empty for a warranty that ends at a mileage, or never. */
  expiresOn: date("expires_on"),
  expiresOnPrecision: precision("expires_on_precision"),
  expiresMiles: integer("expires_miles"),
  covers: text("covers"),
  /** Home warranty plans only: who to call, and what they ask for. */
  contact: jsonb("contact").$type<HomePlanContact>(),
  /** The work or part a warranty came with. */
  timelineId: text("timeline_id").references((): AnyPgColumn => timeline.id),
}, (t) => [index("renewals_expiry").on(t.householdId, t.expiresOn)]);

export const schedules = estate.table("schedules", {
  ...record(),
  title: text("title").notNull(),
  assetId: text("asset_id").references(() => assets.id),
  rule: text("rule", { enum: SCHEDULE_RULE }).notNull(),
  days: integer("days"),
  leadDays: integer("lead_days").notNull().default(14),
  nextDue: date("next_due").notNull(),
  nextDuePrecision: precision("next_due_precision"),
  /** For vehicles: also due after this many miles, if that comes first. */
  everyMiles: integer("every_miles"),
  nextDueMiles: integer("next_due_miles"),
  /** The warranty is only good if this is done on time. */
  forWarranty: boolean("for_warranty").notNull().default(false),
}, (t) => [check("schedules_days", sql`${t.rule} = 'yearly' or ${t.days} > 0`)]);

export const tickets = estate.table("tickets", {
  ...record(),
  title: text("title").notNull(),
  notes: text("notes"),
  status: text("status", { enum: TICKET_STATUS }).notNull().default("new"),
  priority: text("priority", { enum: PRIORITY }).notNull().default("normal"),
  source: text("source", { enum: ["person", "agent", "email", "schedule"] }).notNull(),
  assetId: text("asset_id").references(() => assets.id),
  vendorId: text("vendor_id").references(() => vendors.id),
  scheduleId: text("schedule_id").references(() => schedules.id),
  dueOn: date("due_on"),
  visitStart: at("visit_start"),
  visitEnd: at("visit_end"),
  skipReason: text("skip_reason"),
}, (t) => [
  index("tickets_household").on(t.householdId, t.status),
  uniqueIndex("tickets_one_open_per_schedule").on(t.scheduleId).where(sql`${t.status} not in ('done','skipped')`),
  check("tickets_skip_reason", sql`${t.status} <> 'skipped' or ${t.skipReason} is not null`),
  check("tickets_visit", sql`${t.visitEnd} > ${t.visitStart}`),
]);

export const timeline = estate.table("timeline", {
  ...record(),
  type: text("type", { enum: ["service", "ticket_done", "ticket_skipped", "note"] }).notNull(),
  happenedOn: date("happened_on").notNull(),
  happenedOnPrecision: precision("happened_on_precision"),
  note: text("note").notNull(),
  assetId: text("asset_id").references(() => assets.id),
  ticketId: text("ticket_id").references(() => tickets.id),
  vendorId: text("vendor_id").references(() => vendors.id),
  costCents: integer("cost_cents"),
  mileage: integer("mileage"),
  /** A check of the home's water. TDS is total dissolved solids. */
  pressurePsi: integer("pressure_psi"),
  tdsPpm: integer("tds_ppm"),
}, (t) => [index("timeline_asset").on(t.householdId, t.assetId)]);

export const labels = estate.table("labels", {
  ...record(),
  name: text("name").notNull(),
}, (t) => [uniqueIndex("labels_name").on(t.householdId, sql`lower(${t.name})`)]);

export const labelLinks = estate.table("label_links", {
  ...record(),
  labelId: text("label_id").notNull().references(() => labels.id),
  recordType: text("record_type", { enum: ["asset", "vendor", "ticket"] }).notNull(),
  recordId: text("record_id").notNull(),
}, (t) => [uniqueIndex("label_links_once").on(t.labelId, t.recordType, t.recordId)]);

/** Start and end only. Agents never read this table; they only learn whether a time is open. */
export const busyTimes = estate.table("busy_times", {
  ...record(),
  startsAt: at("starts_at").notNull(),
  endsAt: at("ends_at").notNull(),
});

/** Visits copied to the household's Google calendar, so each is sent once and can be changed or removed. */
export const visitEvents = estate.table("visit_events", {
  ...record(),
  ticketId: text("ticket_id").notNull().references(() => tickets.id),
  calendar: text("calendar").notNull(),
  eventId: text("event_id").notNull(),
  sent: text("sent").notNull(),
}, (t) => [uniqueIndex("visit_events_one_per_ticket").on(t.ticketId)]);

export type Extracted = { summary: string; vendorName: string | null; assetName: string | null; proposedDate: string | null; amount: string | null };

export const messages = estate.table("messages", {
  ...record(),
  direction: text("direction", { enum: ["in", "out"] }).notNull(),
  address: text("address").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  vendorId: text("vendor_id").references(() => vendors.id),
  ticketId: text("ticket_id").references(() => tickets.id),
  status: text("status", { enum: ["to_triage", "accepted", "dismissed", "awaiting_approval", "approved", "rejected", "sending", "sent"] }).notNull(),
  knownSender: boolean("known_sender"),
  paymentWarning: boolean("payment_warning").notNull().default(false),
  extracted: jsonb("extracted").$type<Extracted>(),
  deliveryId: text("delivery_id"),
  reason: text("reason"),
  decidedBy: text("decided_by"),
  decidedAt: at("decided_at"),
  sentAt: at("sent_at"),
  /** Gmail's id for the sent copy. */
  sentId: text("sent_id"),
  /** Why the last try to send it failed. */
  problem: text("problem"),
}, (t) => [uniqueIndex("messages_delivery").on(t.householdId, t.deliveryId)]);

export const auditLog = estate.table("audit_log", {
  ...record(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  input: jsonb("input").notNull(),
  outcome: text("outcome").notNull(),
  /** The conversation turn this belongs to, set by the agents' code and never by the model. */
  turn: text("turn"),
  /** What changed, in plain words from the records. Empty for lookups. */
  saved: text("saved"),
}, (t) => [index("audit_log_turn").on(t.householdId, t.turn)]);

/** A setup question the manager passed over. "Answered" is read from the records instead. */
export const setupAnswers = estate.table("setup_answers", {
  ...record(),
  question: text("question").notNull(),
  answer: text("answer", { enum: ["skipped", "none"] }).notNull(),
}, (t) => [uniqueIndex("setup_answers_once").on(t.householdId, t.question)]);

/** Something a company does or charges for on a regular basis. The app reminds and records, and never pays. */
export const vendorServices = estate.table("vendor_services", {
  ...record(),
  vendorId: text("vendor_id").notNull().references(() => vendors.id),
  description: text("description").notNull(),
  every: integer("every").notNull(),
  unit: text("unit", { enum: ["week", "month", "year"] }).notNull(),
  feeCents: integer("fee_cents"),
  nextDue: date("next_due"),
}, (t) => [index("vendor_services_vendor").on(t.householdId, t.vendorId), check("vendor_services_every", sql`${t.every} > 0`)]);

/** A photo or PDF kept in file storage. Only its whereabouts is kept here. */
export const files = estate.table("files", {
  ...record(),
  recordType: text("record_type", { enum: ["asset", "entry", "plan", "vendor"] }).notNull(),
  recordId: text("record_id").notNull(),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  storageKey: text("storage_key").notNull(),
}, (t) => [index("files_record").on(t.householdId, t.recordId)]);
