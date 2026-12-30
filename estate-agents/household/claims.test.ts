import assert from "node:assert/strict";
import { test } from "node:test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { withoutCodeInDraft, withoutFalseCodeNote } from "../agent/lib/access-codes.ts";
import { carefulModel, type Records, streamOf } from "../agent/lib/careful-model.ts";
import { withoutSending } from "../agent/lib/cannot.ts";
import { correctSavedClaims, falselySaysSaved, onlyAsks, type Saved, unsavedClaims } from "../agent/lib/saved-claims.ts";
import { readTurn } from "../agent/lib/waiting-text.ts";
import { openDb } from "./db.ts";
import { seed } from "./seed.ts";
import { runAsAgent, savedFor } from "./store.ts";

const CLEANED = "Clearwater cleaned the main pool pump yesterday. It cost $120.";
const none: Saved = { now: [], earlier: [] };
const did = (...actions: Saved["now"][number]["action"][]): Saved => ({ now: actions.map((action) => ({ action, line: `${action}.` })), earlier: [] });

test("a claim is false when nothing like it was saved", () => {
  const cases: [string, Saved][] = [
    ["I've logged the cleaning.", did("log_service")],
    ["I’ve logged the cleaning.", did("log_service")],
    ["This information has been logged in the assets record.", did("log_service")],
    ["I've logged the cleaning, so no further action is needed.", did("log_service")],
    ["Service recorded: $120 on December 25.", did("log_service")],
    ["The gutter cleaning has been booked for Monday at 9:00 AM.", did("schedule_visit")],
    ["Gutter cleaning booked for Monday.", did("schedule_visit")],
    ["The visit is now scheduled for Monday.", did("schedule_visit")],
    ["Ticket opened. ID: 123.", did("create_ticket")],
    ["I've opened a ticket and drafted a message.", did("create_ticket")],
    ["The ticket has been marked as done.", did("close_ticket")],
    ["I have updated the ticket.", did("update_ticket")],
    ["The renewal was added to the records.", did("save_renewal")],
    ["Done.", did("label_record")],
  ];
  for (const [reply, truth] of cases) {
    assert.equal(falselySaysSaved(reply, none, CLEANED), true, reply);
    assert.equal(unsavedClaims(reply, truth, CLEANED).length, 0, reply);
  }
  assert.equal(falselySaysSaved("I've logged the cleaning.", did("create_ticket"), CLEANED), true, "a ticket is not a log entry");
});

test("denials, offers, questions and other people's work are left alone", () => {
  for (const fine of [
    "I haven't logged the cleaning.", "Nothing has been booked.", "No ticket was opened.", "I didn't open a ticket and nothing was logged.", "The booking was declined, so the visit was not scheduled.",
    "Would you like it logged?", "Once approved, the visit will be booked.", "I can get it booked for you.", "If the visit has been booked, tell them.", "It couldn't be recorded.",
    "The filter was changed and the pump was cleaned.", "The work was completed yesterday.", "The email says the payment details have been updated.", "There's already an open ticket.", "The request to mark the ticket as done was declined.",
  ]) assert.equal(unsavedClaims(fine, none, CLEANED).length, 0, fine);
});

test("answers read from the records are not claims about this reply", () => {
  const visits = "The gutter cleaning has been booked for Monday. Two visits are scheduled next week.";
  for (const asked of ["What visits are booked for next week?", "Is the gutter cleaning booked?", "What have we spent? When was it last serviced?"]) {
    assert.equal(onlyAsks(asked), true, asked);
    assert.equal(unsavedClaims(visits, none, asked).length, 0, asked);
    assert.equal(falselySaysSaved("I've booked the gutters.", none, asked), true, "its own work is always checked");
  }
  for (const asked of ["Can you book the gutters?", "Did you log it?", "Is it booked? If not, book it.", CLEANED]) assert.equal(onlyAsks(asked), false, asked);
});

test("something saved for an earlier message is questioned, not cut", () => {
  const earlier: Saved = { now: [], earlier: ["log_service"] };
  assert.equal(unsavedClaims("I've logged that.", earlier, "Did you log it?").length, 1);
  assert.equal(correctSavedClaims("I've logged that.", earlier, "Did you log it?"), "I've logged that.");
  assert.equal(correctSavedClaims("The pump is fine. I've logged that.", none, CLEANED), "The pump is fine.\nNothing was saved for this message.");
});

const say = (text: string): LanguageModelV4StreamPart[] => [{ type: "text-start", id: "0" }, { type: "text-delta", id: "0", delta: text }, { type: "text-end", id: "0" }];
async function run(first: LanguageModelV4StreamPart[], second: LanguageModelV4StreamPart[], { saved = none, helpers = [] as string[], asked = CLEANED } = {}) {
  const told: string[] = [];
  const model: any = { doStream: async ({ prompt }: any) => (told.push(prompt.at(-1).content[0].text), { stream: streamOf(second) }) };
  const records: Records = { ...saved, drafts: { saved: 0, waiting: 0 } };
  const { stream } = await carefulModel(async () => records, { asked, managerSaid: asked, helpers }).wrapStream!({ doStream: async () => ({ stream: streamOf(first) }), doGenerate: undefined as never, model, params: { prompt: [] } });
  const out: LanguageModelV4StreamPart[] = [];
  for await (const part of stream as any) out.push(part);
  return { told, out, text: out.map((p) => (p.type === "text-delta" ? p.delta : "")).join("") };
}
const log: LanguageModelV4StreamPart = { type: "tool-call", toolCallId: "1", toolName: "assets", input: '{"message":"x"}' };

test("a false \"logged\" is sent to the right helper, and never reaches the manager", async () => {
  const fixed = await run(say("I've logged the cleaning."), [log]);
  assert.match(fixed.told[0]!, /Nothing has been saved.*call the `assets` tool now/);
  assert.deepEqual([fixed.text, fixed.out], ["", [log]]);
  const stubborn = await run(say("I've logged it."), say("It is logged. The pump is on file."));
  assert.deepEqual([stubborn.told.length, stubborn.text], [1, "The pump is on file.\nNothing was saved for this message."]);
  assert.equal((await run(say("I've logged it."), [], { saved: did("log_service") })).told.length, 0);
});

test("an answer that ends on a promise is sent back to keep it", async () => {
  const asked = "Can you get Clearwater Pools to come look at the pool pump?";
  const draft: LanguageModelV4StreamPart = { ...log, toolName: "communications" };
  const kept = await run(say("There are no emails from them. I'll draft a message to ask them."), [draft], { asked, helpers: ["communications"] });
  assert.match(kept.told[0]!, /call the `communications` tool now/);
  assert.deepEqual([kept.text, kept.out], ["", [draft]]);
  for (const fine of ["Would you like me to draft a message?", "If you agree, I'll draft a message.", "I'll need your approval to book it.", "Let me know what you prefer."]) assert.equal((await run(say(fine), [], { asked })).told.length, 0, fine);
  assert.equal((await run(say("I'll book another time."), [], { asked, helpers: ["scheduling"] })).told.length, 0, "a declined booking isn't retried");
});

test("a promise repeated after the check is cut", async () => {
  const asked = "Can you get Clearwater Pools to come look at the pool pump?";
  assert.equal((await run(say("I'll draft a message."), say("Clearwater is on file. I'll draft a message to them."), { asked })).text, "Clearwater is on file.\n\nNothing was drafted or saved.");
});

test("running commentary before a tool call is never shown", async () => {
  const search: LanguageModelV4StreamPart = { type: "tool-call", toolCallId: "2", toolName: "search_records", input: "{}" };
  assert.deepEqual((await run([...say("Let me search, then I'll draft a message."), search], [])).out, [search]);
});

test("replies never offer or claim to send, or ask for an approval that has nowhere to go", () => {
  const cases = [
    ["I've drafted a message. Once you approve it, I'll send it.", "I've drafted a message."],
    ["I've drafted a message. Would you like me to send it, or would you prefer to review it first?", "I've drafted a message."],
    ["I've drafted a message. The message has been sent to them.", "I've drafted a message."],
    ["The draft is waiting for your approval before it can be sent.", "The draft is saved, but not sent."],
    ["The message is waiting for your approval and has not been sent yet.", "The message is saved and has not been sent yet."],
    ["The draft has been saved and will not be sent until instructed.", "The draft has been saved and has not been sent."],
    ["The draft has been saved (ID: 12) and is ready for review before sending.", "The draft has been saved (ID: 12), but not sent."],
    ["I've drafted a message. I'll let you know once they respond.", "I've drafted a message."],
  ];
  for (const [given, expected] of cases) assert.equal(withoutSending(given!), expected);
  for (const fine of ["Nothing has been sent yet.", "I can draft a message, but I can't send it.", "They sent an email offering January 12 for $420.", "The visit is waiting for your approval.", "**Visits:**\n  - Monday\n    - 9 AM", "No message was drafted, and nothing is waiting for approval."]) assert.equal(withoutSending(fine), fine);
});

test("after a person may have said no, it is not sent back to the helper", async () => {
  const asked = "Book the gutter cleaning for Monday.";
  assert.match((await run(say("The visit has been booked."), say("It was declined."), { asked, helpers: ["scheduling"] })).told[0]!, /Don't call a helper again/);
  assert.match((await run(say("The visit has been booked."), say("x"), { asked })).told[0]!, /`scheduling` tool now/);
  assert.match((await run(say("I've logged it."), say("x"), { helpers: ["assets"] })).told[0]!, /`assets` tool now/);
  assert.match((await run(say("I've logged it."), say("x"), { helpers: ["assets", "assets"] })).told[0]!, /Don't call/);
});

test("the note about a code appears only if the manager gave or mentioned one", async () => {
  const note = "I left the access code out. Please share it with them yourself.";
  assert.equal(withoutFalseCodeNote(`The oil change is on file.\n\n${note}`, "Log today's oil change."), "The oil change is on file.");
  assert.equal(withoutFalseCodeNote(note, "Include our gate code 4411."), note);
  assert.equal(withoutFalseCodeNote("The boiler shows error code 12.", "What is wrong?"), "The boiler shows error code 12.");
  assert.equal((await run(say(`Hello. ${note}`), [])).text, "Hello.");
});

test("a draft is never said to hold a code", () => {
  const note = "I left the access code out. Please share it with them yourself.";
  assert.equal(withoutCodeInDraft(`I've drafted a message to Northside. The draft includes your gate code 4411. It's waiting for your approval.\n\n${note}`), `I've drafted a message to Northside. It's waiting for your approval.\n\n${note}`);
  assert.equal(withoutCodeInDraft("I've drafted a message to Northside, including your gate code 4411. It's waiting."), "I've drafted a message to Northside. It's waiting.");
  for (const fine of [note, "The draft does not include your gate code.", "I've drafted a message without the gate code.", "The ticket mentions the gate code keypad."]) assert.equal(withoutCodeInDraft(fine), fine);
});

test("the manager's words and the helpers called are read from this message only", () => {
  const call = (toolName: string) => ({ role: "assistant", content: [{ type: "tool-call", toolName }] });
  const turn = readTurn([{ role: "user", content: "Gate code 1234" }, call("tickets"), { role: "user", content: [{ type: "text", text: CLEANED }] }, call("assets"), call("search_records"), { role: "user", kind: "task.result", content: "done" }]);
  assert.deepEqual(turn, { asked: CLEANED, managerSaid: `Gate code 1234\n${CLEANED}`, helpers: ["assets"] });
});

test("the records say what each message saved, per household", async () => {
  const db = await openDb();
  const a = await seed(db, { key: "a", userId: "ann", name: "Home A" });
  await seed(db, { key: "b", userId: "ben", name: "Home B" });
  await runAsAgent(db, "tickets", "ann", "create_ticket", { title: "First" }, "s1:turn_0");
  await runAsAgent(db, "assets", "ann", "log_service", { assetId: a.boilerId, happenedOn: "2026-01-02", note: "Bled", scheduleId: "none" }, "s1:turn_1");
  await runAsAgent(db, "tickets", "ann", "create_ticket", { title: "Elsewhere" }, "s_:turn_0");
  const saved = await savedFor(db, "ann", "s1:turn_1");
  assert.deepEqual([saved.now.map((n) => n.action), saved.earlier], [["log_service"], ["create_ticket"]]);
  assert.match(saved.now[0]!.line, /Bled/);
  assert.equal((await savedFor(db, "ann", "s_:turn_0")).earlier.length, 0, "names are matched exactly");
  assert.deepEqual((await savedFor(db, "ben", "s1:turn_1")).now, []);
  await assert.rejects(savedFor(db, "ann", ""));
});
