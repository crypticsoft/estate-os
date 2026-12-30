import assert from "node:assert/strict";
import { before, test } from "node:test";
import { openDb, type Db } from "./db.ts";
import { receiveEmail } from "./intake.ts";
import * as s from "./schema.ts";
import { seed } from "./seed.ts";
import { plus, simulate } from "./simulate.ts";
import { describeRequest, Refused, runAsAgent, runAsPerson } from "./store.ts";
import { onEachDay } from "./time.ts";

let db: Db;
let home: Awaited<ReturnType<typeof simulate>>;
const see = (name: string, input: unknown = {}, user = "ann") => runAsPerson(db, user, name, input) as Promise<any>;

before(async () => {
  db = await openDb();
  home = await simulate(db, "ann");
  await seed(db, { key: "other", userId: "ben", name: "Other home" });
});

test("the calendar shows the week on the household's clock", async () => {
  const week = await see("view_calendar", { from: home.monday, to: plus(home.monday, 6) });
  assert.equal(week.timeZone, "America/New_York");
  assert.deepEqual(week.visits.map((v: any) => [v.title, v.pieces]), [
    [home.visits[0], [{ date: home.monday, from: 720, to: 780 }]],
    [home.visits[1], [{ date: plus(home.monday, 3), from: 600, to: 660 }]],
  ]);
  assert.deepEqual(week.busy.map((b: any) => b.pieces), [
    [{ date: home.monday, from: 480, to: 720 }], [{ date: plus(home.monday, 1), from: 0, to: 1440 }], [{ date: plus(home.monday, 2), from: 540, to: 900 }],
  ]);
  assert.ok(week.due.every((d: any) => d.date >= home.monday && d.date <= plus(home.monday, 6)));
});

test("time that crosses midnight, or a clock change, stays on the right days", () => {
  assert.deepEqual(onEachDay("America/New_York", "2027-01-13T03:00:00Z", "2027-01-13T07:00:00Z"), [{ date: "2027-01-12", from: 1320, to: 1440 }, { date: "2027-01-13", from: 0, to: 120 }]);
  // Clocks go forward on March 14, 2027.
  assert.deepEqual(onEachDay("America/New_York", "2027-03-14T13:00:00Z", "2027-03-14T14:00:00Z"), [{ date: "2027-03-14", from: 540, to: 600 }]);
});

test("the inbox shows the original email and what needs a decision", async () => {
  await receiveEmail(db, { to: "sim@intake.test", from: "office@heat.test", senderVerified: true, subject: "Boiler visit", body: "We can come Tuesday.", deliveryId: "v1" }, async () => ({ summary: "Can come Tuesday", vendorName: null, assetName: null, proposedDate: null, amount: null }));
  await runAsAgent(db, "communications", "ann", "draft_vendor_message", { vendorId: home.vendor("heat"), subject: "Quote", body: "Please send a quote.", reason: "The boiler is due" });
  const inbox = await see("view_inbox");
  assert.deepEqual(inbox.emails.map((e: any) => [e.subject, e.body, e.knownSender]), [["Boiler visit", "We can come Tuesday.", true]]);
  assert.deepEqual(inbox.drafts.map((d: any) => [d.subject, d.reason]), [["Quote", "The boiler is due"]]);
  await see("triage_message", { messageId: inbox.emails[0].id, accept: false });
  assert.deepEqual((await see("view_inbox")).emails, []);
});

test("nobody sees another household, and agents can't open these screens", async () => {
  assert.deepEqual((await see("view_inbox", {}, "ben")).drafts, []);
  assert.deepEqual((await see("view_calendar", { from: home.monday, to: plus(home.monday, 6) }, "ben")).visits, []);
  await assert.rejects(runAsAgent(db, "chief", "ann", "view_inbox", {}), (e) => e instanceof Refused);
  await assert.rejects(see("view_calendar", { from: "2027-01-01", to: "2028-01-01" }), (e) => e instanceof Refused);
});

test("looking isn't written to the audit log", async () => {
  const before = await db.$count(s.auditLog);
  await see("view_inbox");
  assert.equal(await db.$count(s.auditLog), before);
});

test("the approval for a visit that is already booked says it moves, and from when", async () => {
  const [visit] = (await see("view_calendar", { from: home.monday, to: home.monday })).visits;
  const asks = await describeRequest(db, "scheduling", "ann", "schedule_visit", { ticketId: visit.id, date: "2027-01-08", startTime: "14:00", durationMinutes: 60 });
  assert.match(asks, /^Move the visit for "Service the elevator doors" to Friday, January 8, 2027 at 2:00 PM, until 3:00 PM\? It is now booked for Monday, .* at 12:00 PM\./);
});

test("a stopped reply still has a receipt, and only its own household sees it", async () => {
  await runAsAgent(db, "tickets", "ann", "create_ticket", { title: "Fix the gate latch" }, "talk:turn_0");
  const lines = await see("view_receipt", { turn: "talk:turn_0" });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /Fix the gate latch/);
  assert.deepEqual(await see("view_receipt", { turn: "talk:turn_1" }), []);
  assert.deepEqual(await see("view_receipt", { turn: "talk:turn_0" }, "ben"), []);
  await assert.rejects(runAsAgent(db, "chief", "ann", "view_receipt", { turn: "talk:turn_0" }), Refused);
});

test("after a stop, no helper can save anything more for that reply", async () => {
  const save = (turn: string, title: string) => runAsAgent(db, "tickets", "ann", "create_ticket", { title }, turn);
  await save("talk:turn_5", "Saved before the stop");
  await see("stop_reply", { turn: "talk:turn_5" });
  await assert.rejects(save("talk:turn_5", "Too late"), /stopped this request/);
  assert.equal((await see("view_receipt", { turn: "talk:turn_5" })).length, 1);
  // Only that reply is stopped, and only by someone in the same home.
  await save("talk:turn_6", "The next message still works");
  await see("stop_reply", { turn: "talk:turn_7" }, "ben");
  await save("talk:turn_7", "Another home can't stop this");
  await assert.rejects(runAsAgent(db, "chief", "ann", "stop_reply", { turn: "talk:turn_6" }), Refused);
});
