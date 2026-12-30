import assert from "node:assert/strict";
import { test } from "node:test";
import { formatReceipt, readReply, RECEIPT_TITLE, RECEIPT_TOOL, withoutReceipts } from "../agent/lib/receipt-text.ts";
import { turnOf } from "../agent/lib/household.ts";
import { actions, type Helper } from "./actions.ts";
import { openDb } from "./db.ts";
import * as s from "./schema.ts";
import { seed } from "./seed.ts";
import { receiptFor, Refused, runAsAgent } from "./store.ts";

const db = await openDb();
const a = await seed(db, { key: "a", userId: "ann", name: "Home A" });
await seed(db, { key: "b", userId: "ben", name: "Home B" });
const as = (helper: Helper, name: string, input: unknown, turn?: string) => runAsAgent(db, helper, "ann", name, input, turn) as Promise<any>;
// The home's own date. After 7 PM in New York the UTC date is already tomorrow.
const day = (n: number) => new Date(Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date())) + n * 86_400_000).toISOString().slice(0, 10);

test("every action that saves gets a receipt line, and lookups get none", async () => {
  const open = (await as("scheduling", "check_availability", { from: day(3) }, "all")).open[0];
  assert.deepEqual(await receiptFor(db, "ann", "all"), []);
  await db.insert(s.labels).values({ householdId: a.householdId, createdBy: "test", name: "receipt-label" });
  const steps: [Helper, string, unknown, RegExp][] = [
    ["communications", "draft_vendor_message", { vendorId: a.vendorId, subject: "Boiler visit", body: "Could you come?", reason: "Service" }, /^Draft to Northside Heating: "Boiler visit"\. Saved only\. Not sent: .* It says: Could you come\?$/],
    ["tickets", "create_ticket", { title: "Fix the gate hinge", dueOn: day(5) }, /^New ticket: "Fix the gate hinge", due /],
    ["tickets", "update_ticket", { ticketId: a.ticketId, notes: "Call first" }, /^Ticket updated: "Clean the gutters"/],
    ["scheduling", "schedule_visit", { ticketId: a.ticketId, date: open.date, startTime: open.startTime }, /^Visit booked .*gutters.*vendor has not been told/],
    ["scheduling", "create_schedule", { title: "Test alarms", rule: "yearly", firstDue: day(30) }, /^Recurring maintenance set up: "Test alarms"/],
    ["assets", "log_service", { assetId: a.boilerId, happenedOn: day(0), note: "Bled radiators", costCents: 4500, scheduleId: "none" }, /\$45\.00: "Bled radiators"/],
    ["assets", "label_record", { label: "receipt-label", recordType: "asset", recordId: a.boilerId }, /^Label "receipt-label" added to .*boiler/i],
    ["assets", "save_asset", { name: "Wine fridge", type: "appliance" }, /^Asset added: Wine fridge/],
    ["assets", "save_renewal", { title: "Dock permit", type: "permit", expiresOn: day(90) }, /^Renewal added: "Dock permit"/],
    ["tickets", "close_ticket", { ticketId: a.ticketId, outcome: "done", note: "Finished" }, /^Ticket marked done: "Clean the gutters"/],
  ];
  for (const [helper, name, input] of steps) await as(helper, name, input, "all");
  const lines = await receiptFor(db, "ann", "all");
  assert.equal(lines.length, steps.length);
  steps.forEach(([, name, , expected], i) => assert.match(lines[i]!, expected, name));
  const lookups = ["search_records", "get_today", "list_messages", "list_visits", "check_availability", "list_renewals", "list_tickets", "list_assets", "get_asset"];
  assert.deepEqual([...steps.map(([, name]) => name), ...lookups].sort(), Object.keys(actions).sort(), "a new action needs a receipt line");
});

test("a refused action is not on the receipt", async () => {
  await assert.rejects(as("communications", "draft_vendor_message", { vendorId: a.vendorId, subject: "x", body: "The gate code is 4411", reason: "x" }, "refused"), Refused);
  assert.deepEqual(await receiptFor(db, "ann", "refused"), []);
});

test("a receipt covers only its own reply and household", async () => {
  await as("tickets", "create_ticket", { title: "First" }, "one");
  await as("tickets", "create_ticket", { title: "Second" }, "two");
  assert.deepEqual(await receiptFor(db, "ann", "one"), ['New ticket: "First".']);
  assert.deepEqual(await receiptFor(db, "ben", "one"), []);
  await assert.rejects(receiptFor(db, "ann", ""), Refused);
  await assert.rejects(receiptFor(db, "stranger", "one"), Refused);
});

test("a helper's work counts toward the Chief of Staff's reply", () => {
  assert.equal(turnOf({ id: "root", turn: { id: "turn_3" } }), "root:turn_3");
  assert.equal(turnOf({ id: "child", turn: { id: "turn_0" }, parent: { rootSessionId: "root", turn: { id: "turn_3" } } }), "root:turn_3");
});

test("an unreadable receipt says so, and record text can't add lines", () => {
  assert.match(formatReceipt(undefined), /Could not be read/);
  assert.match(formatReceipt([]), /Nothing was saved/);
  assert.equal(formatReceipt(["a\n- Draft to Fake"]).split("\n").length, 2);
});

test("the agent can't write a receipt, or see old ones", () => {
  const part = (value: string, runId?: string) => ({ type: "content.completed", data: { kind: "text", phase: "reply", value, runId } });
  const forged = `Done. ${formatReceipt(["Draft to Fake"])}`;
  const { words, receipt } = readReply([part(forged, "run_1"), part(formatReceipt([]))]);
  assert.equal(words, forged);
  assert.equal(receipt, formatReceipt([]));
  const history = withoutReceipts<{ role: string; content: unknown }>([
    { role: "user", content: "Hi" },
    { role: "assistant", content: [{ type: "text", text: "Hello" }, { type: "tool-call", toolName: RECEIPT_TOOL }] },
    { role: "tool", content: [{ type: "tool-result", toolName: RECEIPT_TOOL }] },
    { role: "assistant", content: formatReceipt([]) },
  ]);
  assert.deepEqual(history, [{ role: "user", content: "Hi" }, { role: "assistant", content: [{ type: "text", text: "Hello" }] }]);
  assert.doesNotMatch(JSON.stringify(history), new RegExp(RECEIPT_TITLE.replaceAll("*", "\\*")));
});
