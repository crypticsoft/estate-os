import { defineAgent } from "eve";
import { settings } from "../../lib/model.ts";

export default defineAgent({
  ...settings,
  description: "Opens, updates, completes and skips household tickets.",
  defaultTools: false,
});
