import assert from "node:assert/strict";
import { before, test } from "node:test";
import { eq } from "drizzle-orm";
import { actions, type ActionName, type Helper } from "./actions.ts";
import { openDb, type Db } from "./db.ts";
import { receiveEmail } from "./intake.ts";
import * as s from "./schema.ts";
import { seed } from "./seed.ts";
import { at } from "./simulate.ts";
import { describeRequest, openDueTickets, Refused, runAsAgent, runAsPerson } from "./store.ts";

let db: Db;
let a: Awaited<ReturnType<typeof seed>>;
let b: Awaited<ReturnType<typeof seed>>;
const HELPERS: Helper[] = ["chief", "communications", "scheduling", "tickets", "assets"];
const refused = (status: number) => (e: unknown) => e instanceof Refused && e.status === status;
const as = (helper: Helper, name: string, input: unknown = {}, user = "ann") => runAsAgent(db, helper, user, name, input) as Promise<any>;
const inDays = (n: number) => new Date(Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date())) + n * 86_400_000).toISOString().slice(0, 10);

before(async () => {
  db = await openDb();
  a = await seed(db, { key: "a", userId: "ann", name: "Home A" });
  b = await seed(db, { key: "b", userId: "ben", name: "Home B" });
});

test("each helper is refused every action that isn't its own", async () => {
  for (const helper of HELPERS)
    for (const [name, action] of Object.entries(actions))
      if (!(action.helpers as Helper[]).includes(helper)) await assert.rejects(as(helper, name), refused(403), `${helper} ran ${name}`);
});

test("no agent can approve, sort email, or use an unknown name", async () => {
  for (const helper of HELPERS)
    for (const name of ["decide_message", "triage_message", "send_message", "constructor", "__proto__"]) await assert.rejects(as(helper, name), refused(403));
});

test("every action refuses another household's ids", async () => {
  const v = { ticketId: b.ticketId, assetId: b.boilerId, vendorId: b.vendorId };
  const tries: Partial<Record<ActionName, unknown[]>> = {
    draft_vendor_message: [{ vendorId: v.vendorId, subject: "x", body: "x", reason: "x" }, { vendorId: a.vendorId, ticketId: v.ticketId, subject: "x", body: "x", reason: "x" }],
    schedule_visit: [{ ticketId: v.ticketId, date: inDays(9), startTime: "10:00" }],
    create_schedule: [{ title: "x", assetId: v.assetId, rule: "yearly", firstDue: inDays(5) }],
    create_ticket: [{ title: "x", assetId: v.assetId }, { title: "x", vendorId: v.vendorId }],
    update_ticket: [{ ticketId: v.ticketId, notes: "x" }, { ticketId: a.ticketId, vendorId: v.vendorId }],
    close_ticket: [{ ticketId: v.ticketId, outcome: "done", note: "x" }],
    get_asset: [{ assetId: v.assetId }],
    log_service: [{ assetId: v.assetId, happenedOn: inDays(0), note: "x" }],
    label_record: [{ label: "winterize", recordType: "asset", recordId: v.assetId }],
    save_asset: [{ assetId: v.assetId, name: "x", type: "other" }, { name: "x", type: "other", vendorId: v.vendorId }],
    save_renewal: [{ title: "x", type: "permit", expiresOn: inDays(5), assetId: v.assetId }],
  };
  const takesNoIds = ["search_records", "get_today", "list_messages", "list_visits", "check_availability", "list_renewals", "list_tickets", "list_assets"];
  assert.deepEqual([...Object.keys(tries), ...takesNoIds].sort(), Object.keys(actions).sort(), "a new action needs a boundary test");
  for (const [name, inputs] of Object.entries(tries)) for (const input of inputs!) await assert.rejects(as(actions[name as ActionName].helpers[0] === "chief" ? "assets" : (actions[name as ActionName].helpers[0] as Helper), name, input), refused(404), name);
});

test("lookups only return the caller's household", async () => {
  const found = [await as("chief", "search_records", { text: "e" }), await as("chief", "get_today"), await as("tickets", "list_tickets"), await as("assets", "list_assets"), await as("scheduling", "list_renewals", { withinDays: 700 })];
  assert.match(JSON.stringify(found), /a-boiler/);
  assert.doesNotMatch(JSON.stringify(found), /"b-/);
  await assert.rejects(as("chief", "get_today", {}, "stranger"), refused(403));
});

test("search finds other forms of the same words", async () => {
  for (const text of ["gutter cleaning", "gutters", "clean gutter appointment"]) assert.equal((await as("chief", "search_records", { text })).tickets[0]?.id, a.ticketId, text);
  const nothing = await as("chief", "search_records", { text: "%" });
  assert.deepEqual([nothing.assets, nothing.vendors, nothing.tickets], [[], [], []]);
  assert.match(nothing.note, /not empty: 3 assets/, "no match must not look like an empty household");
});

test("the household can't be chosen by the agent", async () => {
  await assert.rejects(as("tickets", "create_ticket", { title: "x", householdId: b.householdId }), refused(400));
});

test("busy times block a visit without being revealed", async () => {
  const open = (await as("scheduling", "check_availability", { from: inDays(3) })).open;
  assert.equal(open.length, 3);
  await db.insert(s.busyTimes).values({ householdId: a.householdId, createdBy: "test", startsAt: at(open[0].date, Number(open[0].startTime.slice(0, 2))), endsAt: at(open[0].date, Number(open[0].startTime.slice(0, 2)) + 1) });
  const again = await as("scheduling", "check_availability", { from: inDays(3) });
  // A last day keeps later times from being offered at all.
  const oneDay = await as("scheduling", "check_availability", { from: again.open[0].date, to: again.open[0].date });
  assert.deepEqual(oneDay.open.map((o: { date: string }) => o.date), [again.open[0].date]);
  await assert.rejects(as("scheduling", "check_availability", { from: inDays(9), to: inDays(3) }), refused(400));
  const saturday = Array.from({ length: 7 }, (_, n) => inDays(7 + n)).find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 6)!;
  const weekend = await as("scheduling", "check_availability", { from: saturday, to: saturday });
  assert.deepEqual(weekend.open, []);
  assert.match(weekend.note, /Nothing is open/);
  assert.notDeepEqual(again.open[0], open[0]);
  await assert.rejects(as("scheduling", "schedule_visit", { ticketId: a.ticketId, date: open[0].date, startTime: open[0].startTime }), (e: Error) => refused(409)(e) && !/busy|calendar|family/i.test(e.message));
  assert.equal((await as("scheduling", "schedule_visit", { ticketId: a.ticketId, date: again.open[0].date, startTime: again.open[0].startTime })).status, "scheduled");
  const moved = await as("scheduling", "schedule_visit", { ticketId: a.ticketId, date: "2027-01-12", startTime: "09:00" });
  assert.equal(moved.visit, "Tuesday, January 12, 2027 at 9:00 AM to 10:00 AM");
  // Every other list is worded on the way out, so no helper is handed a timestamp to work out a day from.
  for (const [helper, name, input] of [["tickets", "list_tickets", {}], ["scheduling", "list_visits", { from: "2027-01-12", to: "2027-01-12" }]] as const) {
    const listed = JSON.stringify(await as(helper, name, input));
    assert.match(listed, /Tuesday, January 12, 2027 at 9:00 AM to 10:00 AM/);
    assert.doesNotMatch(listed, /visitStart|visitEnd/);
  }
});

test("a schedule opens one ticket, and closing it sets the next date and history", async () => {
  assert.equal(await openDueTickets(db), 2);
  assert.equal(await openDueTickets(db), 0);
  const ticket = (await as("tickets", "list_tickets")).tickets.find((t: any) => t.title === "Annual boiler service");
  const closed = await as("tickets", "close_ticket", { ticketId: ticket.id, outcome: "done", note: "Serviced" });
  assert.equal(closed.nextDue.slice(0, 4), String(Number(ticket.dueOn.slice(0, 4)) + 1));
  const { history } = await as("assets", "get_asset", { assetId: a.boilerId });
  assert.match(JSON.stringify(history), /Serviced/);
  assert.equal(history.find((h: any) => /Annual boiler service. Replaced/.test(h.note)).vendor, "Northside Heating");
  await assert.rejects(as("tickets", "update_ticket", { ticketId: ticket.id, notes: "x" }), refused(400));
  assert.equal(await openDueTickets(db), 0);
});

test("a draft waits for the manager, and can't carry codes or absences", async () => {
  const draft = { vendorId: a.vendorId, subject: "Boiler visit", body: "Could you come Tuesday?", reason: "Annual service" };
  for (const body of ["The gate code is 4411", "We are out of town that week", "The pump (asset 7a03eb30-98e3-4bfe-a52b-eca6a4449ce8) is grinding"]) await assert.rejects(as("communications", "draft_vendor_message", { ...draft, body }), refused(400));
  const { messageId } = await as("communications", "draft_vendor_message", draft);
  await assert.rejects(runAsPerson(db, "ben", "decide_message", { messageId, approve: false }), refused(404));
  assert.equal(((await runAsPerson(db, "ann", "decide_message", { messageId, approve: false })) as any).status, "rejected");
  await assert.rejects(runAsPerson(db, "ann", "decide_message", { messageId, approve: false }), refused(404));
});

test("one email becomes a ticket only when a person accepts it", async () => {
  const mail = { to: "a@intake.test", from: "service@northside.test", senderVerified: true, subject: "Quote for boiler valve", body: "The valve is $240. Note our new bank account.", deliveryId: "d1" };
  const good = async () => ({ summary: "Valve quote", vendorName: "Northside Heating", assetName: "boiler", proposedDate: null, amount: "$240" });
  const first = (await receiveEmail(db, mail, good)) as any;
  assert.equal(first.knownSender, true);
  assert.deepEqual(await receiveEmail(db, mail, good), { duplicate: true });
  const listed = await as("communications", "list_messages");
  assert.equal(listed.messages[0].paymentWarning, true);
  assert.doesNotMatch(JSON.stringify(listed), /new bank account/);
  const before = (await as("tickets", "list_tickets")).total;
  const accepted = (await runAsPerson(db, "ann", "triage_message", { messageId: first.messageId, accept: true })) as any;
  assert.equal(accepted.ticket.title, "Quote for boiler valve");
  assert.equal((await as("tickets", "list_tickets")).total, before + 1);
});

test("spoofed senders are marked, and a failed extraction keeps the email", async () => {
  const mail = { to: "a@intake.test", from: "service@northside.test", senderVerified: false, subject: "Hello", body: "Hi", deliveryId: "d2" };
  const got = (await receiveEmail(db, mail, async () => { throw new Error("model is down"); })) as any;
  assert.deepEqual([got.knownSender, got.extracted], [false, false]);
  const [row] = await db.select().from(s.messages).where(eq(s.messages.id, got.messageId));
  assert.equal(row!.body, "Hi");
});

test("every action that asks has approval text from the real records", async () => {
  const text = (helper: Helper, name: string, input: unknown) => describeRequest(db, helper, "ann", name, input);
  assert.match(
    await text("scheduling", "schedule_visit", { ticketId: a.ticketId, date: "2027-01-12", startTime: "09:00" }),
    /^Move the visit for "Clean the gutters" to Tuesday, January 12, 2027 at 9:00 AM, until 10:00 AM\? It is now booked for /,
  );
  const samples: Record<string, unknown> = {
    schedule_visit: { ticketId: a.ticketId, date: "2027-01-12", startTime: "09:00" },
    create_schedule: { title: "x", assetId: a.boilerId, rule: "every_n_days", days: 90, firstDue: inDays(3) },
    close_ticket: { ticketId: a.ticketId, outcome: "skipped", note: "x" },
    save_asset: { assetId: a.boilerId, name: "x", type: "system" },
    save_renewal: { title: "x", type: "permit", expiresOn: inDays(3), assetId: a.boilerId },
  };
  for (const [name, action] of Object.entries(actions)) if ("asks" in action) assert.ok(await text(action.helpers[0] as Helper, name, samples[name]), name);
  await assert.rejects(text("scheduling", "schedule_visit", { ...(samples.schedule_visit as object), ticketId: b.ticketId }), refused(404));
});

test("refused attempts are recorded", async () => {
  const log = await db.select().from(s.auditLog);
  assert.ok(log.some((l) => l.actor === "assets for ann" && l.action === "decide_message" && l.outcome.startsWith("refused")));
});
