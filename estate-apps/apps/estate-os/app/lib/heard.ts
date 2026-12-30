// Reads one spoken answer about one appliance. The local model picks out the brand and anything worth
// noting; the age is read here, because the model drops a bare number.
export type Heard = { have: boolean; make: string; years: string; note: string };

// The common makers, so the brand doesn't depend on the model catching it.
const BRANDS = ["Amana", "Bosch", "Electrolux", "Fisher & Paykel", "Frigidaire", "GE", "Haier", "Hisense", "Hotpoint", "JennAir", "Kenmore", "KitchenAid", "LG", "Maytag", "Miele", "Samsung", "Sharp", "Speed Queen", "Sub-Zero", "Thermador", "Viking", "Whirlpool", "Wolf"];

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["twenty", "thirty", "forty", "fifty"];
const NUMBER = new RegExp(`\\b(?:(${TENS.join("|")})(?:[ -](${ONES.slice(1, 10).join("|")}))?|(${ONES.join("|")})|a couple(?: of)? years?|a year|(\\d{1,2}))\\b`, "gi");

/** Every age-like number in what was said. */
export function ages(said: string) {
  return [...said.matchAll(NUMBER)]
    // "Model 500" and "the big one" are not ages.
    .filter((m) => !/\b(?:the|that|this|old|new|big|small|have|got|need)\s$/i.test(said.slice(0, m.index)) || !/^one$/i.test(m[0]))
    .map(([all, ten, unit, one, digits]) => {
      if (digits) return Number(digits);
      if (ten) return 20 + 10 * TENS.indexOf(ten.toLowerCase()) + (unit ? ONES.indexOf(unit.toLowerCase()) : 0);
      if (one) return ONES.indexOf(one.toLowerCase());
      return /couple/i.test(all) ? 2 : 1;
    });
}

const NONE = /^\W*(?:no|nope|none|skip|we don'?t(?: have)?|don'?t have|we do not have|there(?:'s| is) no)\b(?![^.]*\bidea\b)/i;

export function readAnswer(said: string, model: { make?: unknown; years?: unknown; note?: unknown } = {}): Heard {
  const text = said.trim();
  const found = ages(text);
  if (NONE.test(text) && !found.length) return { have: false, make: "", years: "", note: "" };
  // With more than one number, the model says which is the age, and only a number that was said counts.
  const years = found.length === 1 ? found[0] : found.find((n) => n === model.years);
  // A brand that wasn't said is a guess, so it is left out.
  const known = BRANDS.find((b) => new RegExp(`\\b${b}\\b`, "i").test(text));
  const make = known ?? (typeof model.make === "string" && model.make.trim() && text.toLowerCase().includes(model.make.trim().toLowerCase()) ? model.make.trim().slice(0, 60) : "");
  let note = typeof model.note === "string" ? model.note.trim().slice(0, 200) : "";
  // Nothing is thrown away: with no age, what was said is kept to read back.
  if (years === undefined && !note && /\b(?:new|old|recent|forever|while|came with)\b/i.test(text)) note = text.slice(0, 200);
  return { have: true, make, years: years === undefined ? "" : String(years), note };
}
