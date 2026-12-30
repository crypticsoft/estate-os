// Which home's records to open: your own, the made-up Harbor House, or a test home you name.
import type { Db } from "./db.ts";
import * as s from "./schema.ts";
import { addHousehold } from "./store.ts";
import { checkTimeZone } from "./time.ts";

export type TestHome = { slug: string; name: string; timeZone?: string };
export type Home = { folder: string; simulated: boolean; test?: TestHome; flags: string; rest: string[] };

/** Reads --simulated, or --home "Name" with an optional --time-zone. Anything else starting with "--" is refused, so a typo never opens your own records. */
export function chooseHome(words: string[]): Home {
  let simulated = false, name: string | undefined, timeZone: string | undefined;
  const rest: string[] = [];
  const left = words.filter((w) => w !== "--");
  while (left.length) {
    const word = left.shift()!;
    if (word === "--simulated") simulated = true;
    else if (word === "--home" || word === "--time-zone") {
      const value = left.shift()?.trim();
      if (!value || value.startsWith("--")) throw new Error(`${word} needs a value, such as ${word === "--home" ? '--home "Lake House"' : "--time-zone America/Phoenix"}.`);
      if (word === "--home") name = value;
      else timeZone = value;
    } else if (word.startsWith("--")) throw new Error(`Unknown option ${word}. Use --simulated, or --home "Name" with an optional --time-zone.`);
    else rest.push(word);
  }
  if (simulated && name !== undefined) throw new Error("Choose either --simulated or --home, not both.");
  if (timeZone !== undefined && name === undefined) throw new Error("--time-zone goes with --home. Your own records keep the time zone they were saved with.");
  if (name === undefined) return { folder: simulated ? "data/simulated" : "data/household", simulated, flags: simulated ? "--simulated" : "", rest };
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  // "backups" is where the copies of the other test homes are kept.
  if (!slug || slug === "backups") throw new Error(`"${name}" can't be used as a home's name. Use letters or numbers.`);
  if (timeZone !== undefined) checkTimeZone(timeZone);
  return { folder: `data/homes/${slug}`, simulated, test: { slug, name, timeZone }, flags: `--home "${name}"`, rest };
}

/** Creates the test home with you as its manager and nothing else in it. A home saved earlier is left as it is. */
export async function openTestHome(db: Db, userId: string, { slug, name, timeZone }: TestHome) {
  const householdId = `${slug}-home`;
  // Without a time zone, a new home gets this computer's.
  const added = await addHousehold(db, { id: householdId, name, timeZone: timeZone ?? new Intl.DateTimeFormat().resolvedOptions().timeZone, intakeAddress: `${slug}@intake.test` });
  if (added) await db.insert(s.members).values({ householdId, createdBy: "setup", userId, role: "manager" });
  const [saved] = added ? [added] : await db.select().from(s.households);
  if (timeZone && saved!.timeZone !== checkTimeZone(timeZone)) throw new Error(`${saved!.name} is already saved with the time zone ${saved!.timeZone}. Leave --time-zone out, or use a new name.`);
  return { name: saved!.name, timeZone: saved!.timeZone, created: Boolean(added) };
}
