// Intake templates: the baseline details worth having for each kind of thing, and its usual care.
// They suggest and never block. Blanks can be saved, and any other detail can be added to a record.
import type { ASSET_TYPE } from "./schema.ts";

type AssetType = (typeof ASSET_TYPE)[number];
/** Details with their own column in the records. The rest are kept by name, in the record's specs. */
export const STANDARD = { year: "Year", make: "Make", model: "Model", vin: "VIN", plate: "License plate", serialNumber: "Serial number", installedOn: "Installed on", vendorId: "Usual company" } as const;
export type Field = { label: string; hint?: string; options?: string[] };
/** `season` is a month and day, for care that belongs to a time of year. */
export type TemplateRoutine = { title: string; days?: number; season?: string; everyMiles?: number };
export type Meter = "miles" | "hours";
/** `meter` is what its use is counted in. Where it is "hours", every miles figure in the records holds engine hours. */
export type Template = { meter?: Meter; key: string; name: string; type: AssetType; title: string; standard: (keyof typeof STANDARD)[]; fields: Field[]; routines: TemplateRoutine[] };

const MACHINE = ["make", "model", "serialNumber", "installedOn", "vendorId"] as const;

export const TEMPLATES: Template[] = [
  {
    key: "vehicle", name: "Vehicle", type: "vehicle", title: "", standard: ["year", "make", "model", "vin", "plate", "installedOn", "vendorId"],
    fields: [{ label: "Engine" }, { label: "Oil type", hint: "5W-30 synthetic" }, { label: "Tire size", hint: "225/45R17" }, { label: "Title kept at" }, { label: "Insurance policy number" }],
    routines: [{ title: "Oil change", days: 183, everyMiles: 5000 }, { title: "Tire rotation", days: 183, everyMiles: 6000 }, { title: "Brake check", days: 365 }, { title: "State inspection", days: 365 }, { title: "Wash", days: 14 }, { title: "Wax", days: 91 }, { title: "Detailing", days: 183 }],
  },
  {
    key: "boat", name: "Boat", type: "vehicle", meter: "hours", title: "", standard: ["year", "make", "model", "installedOn", "vendorId"],
    fields: [{ label: "Hull ID", hint: "12 characters, on the transom" }, { label: "Engine" }, { label: "Engine serial number" }, { label: "Fuel", options: ["Gasoline", "Diesel", "Electric"] }],
    routines: [{ title: "Engine service", days: 365, everyMiles: 100 }, { title: "Replace the water pump impeller", days: 365 }, { title: "Clean the hull", days: 91 }, { title: "Winterize", season: "11-01" }, { title: "Spring launch check", season: "04-01" }],
  },
  {
    key: "equipment", name: "Mower or equipment", type: "vehicle", meter: "hours", title: "", standard: ["year", "make", "model", "serialNumber", "installedOn", "vendorId"],
    fields: [{ label: "Engine" }, { label: "Oil type" }, { label: "Blade or part number" }],
    routines: [{ title: "Oil change", days: 365, everyMiles: 50 }, { title: "Sharpen the blades", days: 182, everyMiles: 25 }, { title: "Replace the air filter", days: 365, everyMiles: 100 }],
  },
  {
    key: "appliance", name: "Main appliance", type: "appliance", title: "", standard: [...MACHINE],
    fields: [{ label: "Power", options: ["Electric", "Natural gas", "Propane"] }, { label: "Bought from" }, { label: "Filter or part number" }],
    routines: [{ title: "Clean filters and vents", days: 91 }, { title: "Yearly service", days: 365 }],
  },
  {
    key: "hvac", name: "Heating and cooling", type: "system", title: "Heating and cooling", standard: [...MACHINE],
    fields: [{ label: "Equipment", options: ["Furnace and air conditioner", "Heat pump", "Mini-split", "Boiler", "Other"] }, { label: "Filter size", hint: "16x25x4" }, { label: "Area served" }, { label: "Refrigerant", hint: "R-410A" }],
    routines: [{ title: "Cooling service", season: "04-15" }, { title: "Heating service", season: "10-01" }, { title: "Replace air filters", days: 91 }],
  },
  {
    key: "water_heater", name: "Water heater", type: "system", title: "Water heater", standard: [...MACHINE],
    fields: [{ label: "Kind", options: ["Tank", "Tankless", "Heat pump"] }, { label: "Power", options: ["Electric", "Natural gas", "Propane"] }, { label: "Capacity", hint: "50 gallons" }, { label: "Shutoff location" }],
    routines: [{ title: "Flush the tank", days: 365 }, { title: "Test the relief valve", days: 365 }, { title: "Check the anode rod", days: 730 }],
  },
  { key: "system", name: "Another system", type: "system", title: "", standard: [...MACHINE], fields: [], routines: [{ title: "Yearly service", days: 365 }] },
  {
    key: "water", name: "Whole-house water", type: "area", title: "Whole-house water", standard: ["vendorId"],
    fields: [{ label: "Water source", options: ["City", "Well"] }, { label: "Main shutoff location" }, { label: "Pressure regulator" }, { label: "Softener or filter" }],
    routines: [{ title: "Check water pressure and solids (TDS)", days: 91 }, { title: "Look for leaks at sinks, toilets and valves", days: 183 }],
  },
  {
    key: "pests", name: "Pest control", type: "area", title: "Pest control", standard: ["vendorId"],
    fields: [{ label: "Service plan" }, { label: "Areas treated" }, { label: "Products used" }],
    routines: [{ title: "Pest treatment", days: 91 }],
  },
  {
    key: "termites", name: "Termites", type: "area", title: "Termite protection", standard: ["vendorId"],
    fields: [{ label: "Protection", options: ["Bait stations", "Liquid treatment", "None yet"] }, { label: "Termite bond number" }, { label: "Past damage or treatment" }],
    routines: [{ title: "Termite inspection", days: 365 }],
  },
  {
    key: "yard", name: "Yard", type: "area", title: "Yard", standard: ["vendorId"],
    fields: [{ label: "Trees, palms and shrubs" }, { label: "Flower beds" }, { label: "Fertilizer used" }, { label: "Sprinkler zones" }, { label: "Sprinkler controller location" }],
    routines: [{ title: "Mow and edge", days: 14 }, { title: "Spring cleanup and mulch", season: "03-15" }, { title: "Fall leaf cleanup", season: "11-15" }, { title: "Trim trees and shrubs", days: 365 }, { title: "Fertilize trees and shrubs", season: "03-01" }, { title: "Fertilize flower beds", days: 61 }, { title: "Fertilize palm trees", days: 91 }, { title: "Start and test the sprinklers", season: "04-01" }, { title: "Winterize the sprinklers", season: "10-15" }],
  },
  {
    key: "roof", name: "Roof and gutters", type: "area", title: "Roof and gutters", standard: ["vendorId"],
    fields: [{ label: "Roof material" }, { label: "Year of the roof" }, { label: "Gutter guards", options: ["Yes", "No"] }],
    routines: [{ title: "Clean the gutters, spring", season: "05-01" }, { title: "Clean the gutters, fall", season: "11-15" }, { title: "Roof inspection", days: 365 }],
  },
  { key: "area", name: "Another area of the house", type: "area", title: "", standard: ["vendorId"], fields: [], routines: [] },
  { key: "other", name: "Something else", type: "other", title: "", standard: ["make", "model", "serialNumber", "installedOn", "vendorId"], fields: [], routines: [] },
];

export const templatesFor = (type: AssetType) => TEMPLATES.filter((t) => t.type === type);
/** Records from before templates, and ones the agent adds, use the plain one for their type. */
export const templateOf = (asset: { type: AssetType; template: string | null }) => TEMPLATES.find((t) => t.key === asset.template && t.type === asset.type) ?? TEMPLATES.find((t) => t.key === asset.type)!;

/** Cars count miles. Boats and mowers count engine hours. */
export const meterOf = (asset: { type: AssetType; template: string | null }): Meter => templateOf(asset).meter ?? "miles";

/** The baseline details still blank, by name. */
export function missingDetails(asset: { type: AssetType; template: string | null; specs: Record<string, string> } & Record<keyof typeof STANDARD, unknown>) {
  const { standard, fields } = templateOf(asset);
  return [...standard.filter((k) => !asset[k]).map((k) => (k === "installedOn" && asset.type === "vehicle" ? "Bought on" : STANDARD[k])), ...fields.filter((f) => !asset.specs[f.label]).map((f) => f.label)];
}
