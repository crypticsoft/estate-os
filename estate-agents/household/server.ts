// The household service. It is the only program that opens the saved database.
import { mkdirSync } from "node:fs";
import { keepBackups } from "./backup.ts";
import { connectCalendar } from "./calendar.ts";
import { openDb } from "./db.ts";
import { useStorage } from "./files.ts";
import { gmail, readClient, readSignIn } from "./gmail.ts";
import { calendarSettings, google, readKey } from "./google.ts";
import { chooseHome, openTestHome, type Home } from "./homes.ts";
import { household } from "./http.ts";
import { claimFolder } from "./lock.ts";
import { connectMail } from "./mail.ts";
import { seed } from "./seed.ts";
import { simulate } from "./simulate.ts";
import { chooseStorage } from "./storage.ts";
import { checkHouseholds, openDueTickets } from "./store.ts";

let home: Home;
try {
  home = chooseHome(process.argv.slice(2));
  if (home.test && !process.env.LOCAL_USER) throw new Error("LOCAL_USER is not set in .env.local. Run: npm run setup");
  mkdirSync(home.test ? "data/homes" : "data", { recursive: true });
  // The simulated estate and each test home have their own folder, so trying things there never touches your usual records.
  claimFolder(home.folder);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
const { folder, simulated, test } = home;
// Only your own records connect to Google, so nothing made up is ever sent.
const own = !simulated && !test;
const db = await openDb(folder).catch((error: Error) => {
  console.error(`The saved records in ${folder} can't be opened, and may be damaged. To see the copies you can put back: npm run household:restore${home.flags ? ` -- ${home.flags}` : ""}\n${String(error.cause ?? error)}`);
  process.exit(1);
});
if (process.env.LOCAL_USER && simulated) await simulate(db, process.env.LOCAL_USER);
else if (test) {
  const opened = await openTestHome(db, process.env.LOCAL_USER!, test).catch((error: Error) => {
    console.error(error.message);
    process.exit(1);
  });
  console.log(`[household] ${opened.created ? "made" : "opened"} the test home "${opened.name}", ${opened.timeZone}`);
} else if (process.env.LOCAL_USER) await seed(db, { key: "demo", userId: process.env.LOCAL_USER, name: "Demo home" });

// Photos and files. Off unless .env.local turns them on; see "Photos and files" in the README.
useStorage(chooseStorage(process.env, { folder, home: test?.name }));

await checkHouseholds(db);
await keepBackups(db, folder);

const sweep = () => openDueTickets(db).then((n) => n && console.log(`[schedules] opened ${n} ticket(s)`)).catch((e) => console.error("[schedules]", e));
await sweep();
setInterval(sweep, 60_000);

// Optional: the household's Google calendar. See "Google Calendar" in the README.
const settings = calendarSettings();
if (settings && process.env.LOCAL_USER && !test) {
  // Made-up visits never go to a real calendar.
  const visits = own ? settings.visits : undefined;
  await connectCalendar(db, process.env.LOCAL_USER, google(readKey(settings.keyFile), { canWrite: Boolean(visits) }), { busy: settings.busy, visits });
}

// Optional: the household's Gmail. See "Gmail" in the README. The simulated estate and test homes never connect one, so nothing made up is ever sent.
const clientFile = process.env.GMAIL_CLIENT_FILE?.trim();
if (clientFile && process.env.LOCAL_USER && own) {
  const signIn = readSignIn(clientFile);
  if (signIn) await connectMail(db, process.env.LOCAL_USER, gmail(readClient(clientFile), signIn)).then(() => console.log("[mail] Gmail is connected"));
  else console.log("[mail] Gmail isn't connected yet. Run: npm run mail:connect");
}

const port = Number(process.env.HOUSEHOLD_PORT ?? 4310);
household(() => db).listen(port, "127.0.0.1", () => console.log(`[household] ${simulated ? "simulated estate" : test ? `test home "${test.name}"` : "records"} ready at http://127.0.0.1:${port}`));
