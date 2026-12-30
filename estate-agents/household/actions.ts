// The one list of what agents can do: input checks, who may call it, and whether a person must agree.
// The agents build their tools from it, and the household service enforces it again.
import { z } from "zod";
import { binderActions, binderViews } from "./binder.ts";
import { ASSET_TYPE, PRIORITY, RENEWAL_TYPE, SCHEDULE_RULE } from "./schema.ts";

export type Helper = "chief" | "communications" | "scheduling" | "tickets" | "assets";
type Action = { description: string; input: z.ZodType; helpers: Helper[]; asks?: string };

const id = z.string().min(1).describe("Record id from an earlier lookup. Never guess one.");
const optionalId = z.string().min(1).optional().describe("Leave this out unless a lookup returned the exact id.");
const day = z.iso.date().describe("YYYY-MM-DD");
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:MM, such as 14:00").describe("Time on the household's own clock, 24-hour HH:MM. 2 PM is 14:00. Never convert it to UTC.");
const words = (max: number) => z.string().trim().min(1).max(max);
const everyone: Helper[] = ["chief", "communications", "scheduling", "tickets", "assets"];

export const actions = {
  search_records: {
    description: "Find assets, vendors and tickets by name, or by label. Returns their ids. Use one or two key words, such as 'boiler'. To see every asset, use list_assets instead.",
    input: z.strictObject({ text: words(80) }),
    helpers: everyone,
  },
  list_assets: {
    description: "Every asset the household has, or every one of a type, grouped by type with the counts. Use its counts and groups as they are. Use it for 'what do we have' and 'how many'.",
    input: z.strictObject({ type: z.enum(ASSET_TYPE).optional().describe("Leave this out to list everything") }),
    helpers: ["chief", "assets"],
  },
  get_today: {
    description: "The household's name, how many records it has, and today's overview: overdue tickets, visits in the next 7 days, renewals due in 60 days, and what is waiting for a person.",
    input: z.strictObject({}),
    helpers: ["chief"],
  },

  list_messages: {
    description: "Vendor emails waiting to be sorted, with the details taken from each one.",
    input: z.strictObject({}),
    helpers: ["communications"],
  },
  draft_vendor_message: {
    description: "Write a message to a vendor and save it as a draft. This does not send anything.",
    input: z.strictObject({ vendorId: id, ticketId: optionalId, subject: words(150), body: words(3000), reason: words(300).describe("Why this message is needed, for the person approving it") }),
    helpers: ["communications"],
  },

  list_visits: {
    description: "Visits booked between two dates.",
    input: z.strictObject({ from: day, to: day }),
    helpers: ["scheduling"],
  },
  check_availability: {
    description: "Suggests up to three open visit times on weekdays from a date, up to a last day if one is given, for when no exact time was asked for. Times are on the household's own clock. It never says why other times are taken.",
    input: z.strictObject({ from: day.describe("The first day wanted, never the last one"), to: day.optional().describe("The last day wanted, when the request names a span such as a week"), durationMinutes: z.int().min(30).max(480).default(60) }),
    helpers: ["scheduling"],
  },
  list_renewals: {
    description: "Warranties, insurance, registrations and other renewals that expire within a number of days.",
    input: z.strictObject({ withinDays: z.int().min(1).max(730).default(60) }),
    helpers: ["scheduling"],
  },
  schedule_visit: {
    description: "Book or move the visit for an existing ticket.",
    input: z.strictObject({ ticketId: id, date: day, startTime: clock, durationMinutes: z.int().min(15).max(720).default(60) }),
    helpers: ["scheduling"],
    asks: "It changes the household calendar.",
  },
  create_schedule: {
    description: "Set up recurring maintenance.",
    input: z.strictObject({ title: words(150), assetId: optionalId, rule: z.enum(SCHEDULE_RULE), days: z.int().min(1).max(3650).optional().describe("Needed unless the rule is yearly"), firstDue: day })
      .refine((s) => s.rule === "yearly" || s.days, "days is needed unless the rule is yearly"),
    helpers: ["scheduling"],
    asks: "It creates work far into the future.",
  },

  list_tickets: {
    description: "Open tickets, soonest due first, with the total.",
    input: z.strictObject({ includeClosed: z.boolean().default(false) }),
    helpers: ["tickets"],
  },
  create_ticket: {
    description: "Open a ticket for work that still needs doing. Work already done is logged on its asset instead. Search first, so it links to the right asset and does not repeat an open ticket.",
    input: z.strictObject({ title: words(150), notes: words(2000).optional(), priority: z.enum(PRIORITY).default("normal"), assetId: optionalId, vendorId: optionalId, dueOn: day.optional() }),
    helpers: ["tickets"],
  },
  update_ticket: {
    description: "Change a ticket's notes, priority, vendor or due date, or mark it open or waiting on a vendor.",
    input: z.strictObject({ ticketId: id, notes: words(2000).optional(), priority: z.enum(PRIORITY).optional(), vendorId: optionalId, dueOn: day.optional(), status: z.enum(["open", "waiting_on_vendor"]).optional() }),
    helpers: ["tickets"],
  },
  close_ticket: {
    description: "Complete a ticket, or skip it with a reason.",
    input: z.strictObject({ ticketId: id, outcome: z.enum(["done", "skipped"]), note: words(1000).describe("What was done, or why it is skipped"), costCents: z.int().min(0).optional() }),
    helpers: ["tickets"],
    asks: "It writes permanent history and sets the next due date.",
  },

  get_asset: {
    description: "One asset's details, open tickets, renewals and service history.",
    input: z.strictObject({ assetId: id }),
    helpers: ["assets"],
  },
  log_service: {
    description: "Add completed work, a cost or a mileage reading to an asset's history.",
    input: z.strictObject({ assetId: id, happenedOn: day, note: words(1000), costCents: z.int().min(0).optional(), mileage: z.int().min(0).optional().describe("Odometer miles, or engine hours for a boat or mower"), scheduleId: optionalId.describe("If this work was one of the asset's routines: the routine's id, so it starts over. If it wasn't: none") }),
    helpers: ["assets"],
  },
  label_record: {
    description: "Add or remove a label that is already on the household's list.",
    input: z.strictObject({ label: words(40), recordType: z.enum(["asset", "vendor", "ticket"]), recordId: id, remove: z.boolean().default(false) }),
    helpers: ["assets"],
  },
  save_asset: {
    description: "Add an asset, or change one by giving its id.",
    input: z.strictObject({ assetId: optionalId, name: words(100), type: z.enum(ASSET_TYPE).describe("area is a part of the home, such as the roof or the whole-house water"), zone: words(60).optional(), make: words(60).optional(), model: words(60).optional(), serialNumber: words(80).optional(), vin: words(17).optional().describe("Vehicles only"), plate: words(20).optional().describe("Vehicles only"), year: z.int().min(1885).max(2100).optional().describe("Vehicles only: model year"), installedOn: day.optional(), vendorId: optionalId, specs: z.record(z.string(), z.string()).optional() }),
    helpers: ["assets"],
    asks: "Later answers depend on this record.",
  },
  save_renewal: {
    description: "Record a warranty, insurance, registration or other renewal date.",
    input: z.strictObject({ title: words(150), type: z.enum(RENEWAL_TYPE), expiresOn: day, assetId: optionalId, vendorId: optionalId }),
    helpers: ["assets"],
    asks: "Later answers depend on this record.",
  },
} satisfies Record<string, Action>;

export type ActionName = keyof typeof actions;
export const isAction = (name: string): name is ActionName => Object.hasOwn(actions, name);
export const allowed = (helper: string, name: ActionName) => (actions[name].helpers as string[]).includes(helper);

/** Only a signed-in person can do these. No agent has a tool for them, and the service refuses agents that try. */
const visitTime = { date: day, startTime: clock, durationMinutes: z.int().min(15).max(720).default(60) };

export const personActions = {
  ...binderActions,
  /** Approving sends it at once. `version` says which exact words and address were on the screen, so nothing else can be approved. */
  decide_message: z.discriminatedUnion("approve", [z.strictObject({ messageId: id, approve: z.literal(true), version: words(100) }), z.strictObject({ messageId: id, approve: z.literal(false) })]),
  /** For an email that may or may not have gone out: back to a draft, once Gmail's Sent folder shows no copy. */
  redraft_message: z.strictObject({ messageId: id }),
  /** Emails are read from, and sent to, only the addresses saved here. */
  save_vendor_email: z.strictObject({ vendorId: id, email: z.email().max(200).transform((e) => e.toLowerCase()) }),
  triage_message: z.strictObject({ messageId: id, accept: z.boolean() }),
  /** Books or moves a visit from the calendar page: for a ticket already open, or for new work. Pressing Save is the approval. */
  save_visit: z.strictObject({ ...visitTime, ticketId: optionalId, title: words(150).optional(), vendorId: optionalId, assetId: optionalId })
    .refine((v) => Boolean(v.ticketId) !== Boolean(v.title), "Choose a ticket, or say what the visit is for."),
  /** Takes the visit off the calendar. The work still needs doing, so its ticket stays open. */
  cancel_visit: z.strictObject({ ticketId: id }),
  /** Nothing more is saved for this reply, even by a helper that was already partway through. */
  stop_reply: z.strictObject({ turn: words(200) }),
} as const;

/** What the app shows the signed-in person. Read-only, and agents have no tool for these: they include why a time is taken and the original emails. */
export const personViews = {
  ...binderViews,
  view_today: z.strictObject({}),
  view_calendar: z.strictObject({ from: day, to: day }).refine((r) => r.from <= r.to && Date.parse(r.to) - Date.parse(r.from) <= 62 * 86_400_000, "Ask for up to two months, first day first"),
  /** What the booking form offers. */
  view_bookable: z.strictObject({}),
  /** Whether a time can be booked, and anything to look at twice, before Save is pressed. */
  check_visit: z.strictObject({ ...visitTime, ticketId: optionalId }),
  view_inbox: z.strictObject({}),
  /** For a reply that was stopped before it could end with its own receipt. */
  view_receipt: z.strictObject({ turn: words(200) }),
} as const;
