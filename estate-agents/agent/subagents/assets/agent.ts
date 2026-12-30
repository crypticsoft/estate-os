import { defineAgent } from "eve";
import { settings } from "../../lib/model.ts";

export default defineAgent({
  ...settings,
  description: "Looks up and records details, service history, labels and warranties for the household's systems, appliances and vehicles.",
  defaultTools: false,
});
