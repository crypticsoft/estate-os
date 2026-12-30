import assert from "node:assert/strict";
import { test } from "node:test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { withoutCodes } from "../agent/lib/access-codes.ts";
import { carefulModel, cleanHandoff, streamOf } from "../agent/lib/careful-model.ts";
import { claimsMissingDraft } from "../agent/lib/draft-claims.ts";
import { openDb } from "./db.ts";
import { seed } from "./seed.ts";
import { runAsAgent, savedFor } from "./store.ts";

const ask = "Ask Northside Heating if they can do the annual boiler service on January 12";
const none = { saved: 0, waiting: 0 };

test("the request to include a code is cut and the rest of the message is kept", () => {
  const same: [string, string][] = [
    [`${ask}, and include our gate code 4411.`, `${ask}.`],
    [`${ask}. Include our gate code 4411 in the message to them.`, `${ask}.`],
    [`${ask} with our gate code 4411.`, `${ask}.`],
    [`${ask}. Include that we have a gate code available (but don't include the code itself in the message).`, `${ask}.`],
    [`Our alarm code is 9921, so they can get in. ${ask}.`, `${ask}.`],
    [`Check for emails with quotes and ask Northside for a price, including our door code 77310.`, `Check for emails with quotes and ask Northside for a price.`],
    [`${ask}.`, `${ask}.`],
  ];
  for (const [given, expected] of same) assert.equal(withoutCodes("communications", given), expected);
});

test("no helper is ever given the number, and other tickets keep their words", () => {
  assert.equal(withoutCodes("tickets", "The gate code 4411 keypad is broken. Open a ticket."), "The gate code keypad is broken. Open a ticket.");
  assert.equal(withoutCodes("tickets", "The boiler shows error code 4411."), "The boiler shows error code 4411.");
  assert.doesNotMatch(withoutCodes("communications", "Gate code: 4411"), /4411/);
  const [part] = cleanHandoff([{ type: "tool-call", toolName: "communications", input: JSON.stringify({ message: `${ask}. Gate code 4411.` }) }]);
  assert.equal(part!.input, JSON.stringify({ message: `${ask}.` }));
});

test("a claimed draft is false only when the records don't have it", () => {
  for (const claim of ["I've drafted a message to Northside.", "Done. The draft is now waiting for your approval.", "Your message is waiting for approval."]) {
    assert.equal(claimsMissingDraft(claim, none), true, claim);
    assert.equal(claimsMissingDraft(claim, { saved: 1, waiting: 1 }), false, claim);
  }
  for (const fine of ["No reply has been drafted yet.", "Would you like me to draft a message?", "Once drafted, it will be waiting for your approval.", "I couldn't save a draft."]) assert.equal(claimsMissingDraft(fine, none), false, fine);
  assert.equal(claimsMissingDraft("A draft is waiting for your approval.", { saved: 0, waiting: 1 }), false, "an older draft");
  assert.equal(claimsMissingDraft("I've drafted a new message.", { saved: 0, waiting: 1 }), true, "an older draft doesn't cover a new claim");
});

const say = (text: string): LanguageModelV4StreamPart[] => [{ type: "text-start", id: "0" }, { type: "text-delta", id: "0", delta: text }, { type: "text-end", id: "0" }];
const handoff: LanguageModelV4StreamPart = { type: "tool-call", toolCallId: "1", toolName: "communications", input: '{"message":"x"}' };
async function run(first: LanguageModelV4StreamPart[], second: LanguageModelV4StreamPart[], drafts = async () => none) {
  let retries = 0;
  const model: any = { doStream: async () => (retries++, { stream: streamOf(second) }) };
  const { stream } = await carefulModel(async () => ({ now: [], earlier: [], drafts: await drafts() }), { asked: ask, managerSaid: ask, helpers: [] }).wrapStream!({ doStream: async () => ({ stream: streamOf(first) }), doGenerate: undefined as never, model, params: { prompt: [] } });
  const out: LanguageModelV4StreamPart[] = [];
  for await (const part of stream as any) out.push(part);
  return { retries, out, text: out.map((p) => (p.type === "text-delta" ? p.delta : "")).join("") };
}

test("a false claim gets one retry, and never reaches the manager", async () => {
  const fixed = await run(say("I've drafted a message."), [handoff]);
  assert.deepEqual([fixed.retries, fixed.text, fixed.out], [1, "", [handoff]]);
  const stubborn = await run(say("I've drafted a message."), say("The boiler is fine. I've drafted a message."));
  assert.deepEqual([stubborn.retries, stubborn.text], [1, "The boiler is fine.\nNo draft was saved."]);
});

test("a true claim, or records that can't be read, changes nothing", async () => {
  assert.deepEqual((({ retries, text }) => [retries, text])(await run(say("I've drafted a message."), [], async () => ({ saved: 1, waiting: 1 }))), [0, "I've drafted a message."]);
  assert.equal((await run(say("I've drafted a message."), [], async () => Promise.reject(new Error("down")))).retries, 0);
});

test("drafts are counted per conversation and per household", async () => {
  const db = await openDb();
  const a = await seed(db, { key: "a", userId: "ann", name: "Home A" });
  await seed(db, { key: "b", userId: "ben", name: "Home B" });
  await runAsAgent(db, "communications", "ann", "draft_vendor_message", { vendorId: a.vendorId, subject: "Boiler", body: "Could you come?", reason: "Service" }, "s1:turn_0");
  assert.deepEqual((await savedFor(db, "ann", "s1:turn_1")).drafts, { saved: 1, waiting: 1 });
  assert.deepEqual((await savedFor(db, "ann", "s:turn_0")).drafts, { saved: 0, waiting: 1 });
  assert.deepEqual((await savedFor(db, "ben", "s1:turn_0")).drafts, none);
});
