import assert from "node:assert/strict";
import { test } from "node:test";
import { readReply } from "../agent/lib/receipt-text.ts";
import { readdirSync } from "node:fs";
import { alreadySaid, HELPERS, mustWait, WAIT_TOOL, withoutPromises, WORKING } from "../agent/lib/waiting-text.ts";

const manager = { role: "user", kind: "user", content: "Open a ticket" };
const handoff = [{ role: "assistant", content: [{ type: "tool-call", toolName: "tickets" }] }, { role: "tool", content: [{ type: "tool-result", toolName: "tickets" }] }];
const note = { role: "user", kind: "context.state", content: "[Tasks]" };
const result = { role: "user", kind: "task.result", content: "<task_result/>" };
const said = { role: "assistant", content: [{ type: "text", text: WORKING }] };
const working = { working: [{}] }, idle = { working: [] }, tools = { [WAIT_TOOL]: {} };

test("the agent waits while any helper is working", () => {
  assert.equal(mustWait([manager, ...handoff, note], working, tools), true);
  assert.equal(mustWait([manager, ...handoff, said, result, note], working, tools), true, "one of two helpers is done");
});

test("it speaks once every helper is done", () => {
  assert.equal(mustWait([manager, ...handoff, said, result], idle, tools), false);
  assert.equal(mustWait([manager], undefined, tools), false);
});

test("a new message from the manager is answered right away", () => {
  assert.equal(mustWait([manager, ...handoff, said, manager, note], working, tools), false);
});

test("it never waits when waiting isn't possible", () => assert.equal(mustWait([manager, ...handoff], working, {}), false));

test("the status shows once per request, and isn't part of the answer", () => {
  assert.equal(alreadySaid([manager, ...handoff]), false);
  assert.equal(alreadySaid([manager, ...handoff, said, result]), true);
  assert.equal(alreadySaid([manager, said, manager, ...handoff]), false);
  const part = (value: string) => ({ type: "content.completed", data: { kind: "text", phase: "reply", runId: "r", value } });
  assert.equal(readReply([part(WORKING), part("Done.")]).words, "Done.");
});

test("what it says while using a tool is dropped, and an answer is kept", () => {
  const text = [{ type: "text-start" }, { type: "text-delta" }, { type: "text-end" }];
  const call = (toolName: string) => ({ type: "tool-call", toolName });
  assert.deepEqual(withoutPromises([...text, call("communications"), { type: "finish" }]), [call("communications"), { type: "finish" }]);
  assert.deepEqual(withoutPromises([...text, call("search_records")]), [call("search_records")]);
  assert.equal(withoutPromises([...text, { type: "finish" }]).length, 4);
});

test("every helper is on the list", () => assert.deepEqual(readdirSync("agent/subagents").sort(), HELPERS));
