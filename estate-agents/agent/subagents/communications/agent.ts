import { defineAgent } from "eve";
import { settings } from "../../lib/model.ts";

export default defineAgent({
  ...settings,
  description: "Reads the vendor emails that have come in, and drafts anything to ask, tell or request from a vendor. Drafts are only saved. Cannot send anything.",
  defaultTools: false,
});
