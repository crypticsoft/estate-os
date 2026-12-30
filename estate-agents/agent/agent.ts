import { defineAgent } from "eve";
import { defineHarness } from "eve/experimental/harness";
import { settings, stepLimit } from "./lib/model.ts";
import { receiptHarness } from "./lib/receipt.ts";
import { waitingHarness } from "./lib/waiting.ts";

// defaultTools: false leaves only the two lookup tools and the four helpers.
// Don't add `tool: false` here: in eve 1.28.0 it hides the helpers as well.
export default defineAgent({ ...settings, defaultTools: false, experimental: { harness: defineHarness({ use: [receiptHarness, waitingHarness, stepLimit] }) } });
