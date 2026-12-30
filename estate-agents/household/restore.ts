// Lists the saved copies, or puts one back.
//   npm run household:restore                       list copies of your records
//   npm run household:restore -- 1                  put back number 1, the newest
//   npm run household:restore -- --simulated 1      the same, for the simulated estate
//   npm run household:restore -- --home "Name" 1    the same, for a test home
import { checkBackup, listBackups, restore } from "./backup.ts";
import { chooseHome, type Home } from "./homes.ts";
import { claimFolder } from "./lock.ts";

let home: Home;
try {
  home = chooseHome(process.argv.slice(2));
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
const { folder, flags, rest: [choice] } = home;
const copies = listBackups(folder);
const when = (d: Date) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

try {
  if (!copies.length) throw new Error(`There are no copies of ${folder} yet. The service makes one each time it starts.`);
  if (!choice) {
    console.log(`Copies of ${folder}, newest first:`);
    for (const [i, c] of copies.entries()) {
      const holds = await checkBackup(c.path).then((n) => `${n.assets} assets, ${n.tickets} tickets, ${n.timeline} history entries`, () => "CAN'T BE OPENED");
      console.log(`${String(i + 1).padStart(3)}  ${when(c.taken)}  ${holds}`);
    }
    console.log(`\nTo put one back, stop the service, then: npm run household:restore -- ${flags ? `${flags} ` : ""}1`);
  } else {
    const copy = /^\d+$/.test(choice) ? copies[Number(choice) - 1] : undefined;
    if (!copy) throw new Error(`Choose a number from 1 to ${copies.length}.`);
    claimFolder(folder);
    const { counts, aside } = await restore(folder, copy.path);
    console.log(`Put back the copy from ${when(copy.taken)}: ${counts.assets} assets, ${counts.tickets} tickets, ${counts.timeline} history entries.`);
    if (aside) console.log(`The records it replaced were kept in ${aside}.`);
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
