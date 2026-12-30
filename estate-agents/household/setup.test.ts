// Setup progress is read from the records, so a home already filled in shows where it really is.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { openDb, type Db } from "./db.ts";
import { openTestHome } from "./homes.ts";
import { runAsAgent, runAsPerson } from "./store.ts";

let db: Db;
const see = (name: string, input: unknown = {}) => runAsPerson(db, "ann", name, input) as Promise<any>;
const state = async (key: string) => (await see("view_setup")).groups.flatMap((g: any) => g.questions).find((q: any) => q.key === key).state;

beforeEach(async () => {
  db = await openDb();
  await openTestHome(db, "ann", { slug: "blank", name: "Blank", timeZone: "America/Phoenix" });
});

test("an empty home starts at none of eighteen", async () => {
  const setup = await see("view_setup");
  assert.deepEqual([setup.done, setup.total, setup.fresh, setup.card], [0, 18, true, true]);
});

test("records answer questions, and a skip doesn't count", async () => {
  await see("save_vendor", { name: "Desert Air", trade: "AC and heating" });
  await see("save_record", { type: "vehicle", name: "Wagon", routines: [{ title: "Oil change", days: 183, lastDone: "2026-11" }] });
  await see("answer_setup", { question: "roof", answer: "none" });
  await see("answer_setup", { question: "warranty", answer: "skipped" });
  const setup = await see("view_setup");
  // Trades, vehicles, oil and the roof.
  assert.deepEqual([setup.done, setup.fresh], [4, false]);
  assert.deepEqual([await state("trades"), await state("outdoors"), await state("oil"), await state("warranty"), await state("registration")], ["answered", "open", "answered", "skipped", "open"]);
  await see("answer_setup", { question: "warranty", answer: null });
  assert.equal(await state("warranty"), "open");
});

test("the card can be put away, and agents can't answer", async () => {
  await see("answer_setup", { question: "card", answer: "none" });
  assert.equal((await see("view_setup")).card, false);
  await assert.rejects(runAsAgent(db, "chief", "ann", "answer_setup", { question: "roof", answer: "none" }), /can't use/);
});

test("a waiting job is opened from a plain form, by the manager only", async () => {
  const { said } = await see("open_ticket", { title: "Roof inspection is due", notes: "Ask for two prices" });
  assert.equal(said, "Ticket opened: Roof inspection is due.");
  assert.equal(await state("waiting"), "answered");
  await assert.rejects(runAsAgent(db, "tickets", "ann", "open_ticket", { title: "x" }), /can't use/);
});

test("an opened job with no date still shows on Today", async () => {
  await see("open_ticket", { title: "Roof inspection is due" });
  const { jobs } = await see("view_today", {}) as unknown as { jobs: { overdue: number; list: { title: string; dueOn: string | null }[] } };
  assert.ok(jobs.list.some((j) => j.title === "Roof inspection is due" && j.dueOn == null));
  assert.equal(jobs.overdue, 0);
});
