import { defineAgent } from "eve";
import { settings } from "../../lib/model.ts";

export default defineAgent({
  ...settings,
  description: "Works on the household's own calendar: open times, visits for existing tickets, recurring maintenance and renewals. Cannot contact vendors or know when they are free.",
  defaultTools: false,
});
