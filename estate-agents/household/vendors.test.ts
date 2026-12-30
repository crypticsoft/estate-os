import assert from "node:assert/strict";
import { test } from "node:test";
import { openDb } from "./db.ts";
import { openTestHome } from "./homes.ts";
import { runAsAgent, runAsPerson } from "./store.ts";

test("the manager adds and corrects vendors; no agent can", async () => {
  const db = await openDb();
  await openTestHome(db, "local-dev", { slug: "lake", name: "Lake", timeZone: "America/Phoenix" });
  const save = (input: object) => runAsPerson(db, "local-dev", "save_vendor", input) as Promise<{ id: string; said: string }>;
  type Row = { name: string; trade: string; contact: string | null; phone: string | null; email: string | null; notes: string | null };
  const list = async () => ((await runAsPerson(db, "local-dev", "view_binders", {})) as { vendors: Row[] }).vendors.map((v) => [v.name, v.trade, v.contact, v.phone, v.email, v.notes]);

  const added = await save({ name: "Northside Heating", trade: "HVAC", contact: "Sam", phone: "(555) 010-0100", email: "Service@Northside.test", notes: "12 Example St" });
  assert.equal(added.said, "Added vendor: Northside Heating.");
  assert.deepEqual(await list(), [["Northside Heating", "HVAC", "Sam", "(555) 010-0100", "service@northside.test", "12 Example St"]]);
  await assert.rejects(save({ name: "northside heating", trade: "HVAC" }), /already a vendor/);
  await assert.rejects(save({ name: "Other", trade: "HVAC", email: "service@northside.test" }), /already uses/);
  await assert.rejects(save({ name: "Other", trade: "HVAC", email: "nope" }), /email address/);
  const found = (await runAsAgent(db, "assets", "local-dev", "search_records", { text: "Northside" })) as { vendors: { phone: string; contact: string }[] };
  assert.deepEqual([found.vendors[0]!.contact, found.vendors[0]!.phone], ["Sam", "(555) 010-0100"]);
  // Saving it again under its own name is a correction, and a detail left out is cleared.
  await save({ vendorId: added.id, name: "Northside Heating", trade: "Heating and cooling" });
  assert.deepEqual(await list(), [["Northside Heating", "Heating and cooling", null, null, null, null]]);
  await assert.rejects(runAsAgent(db, "assets", "local-dev", "save_vendor", { name: "Sneaky", trade: "Any" }));
});
