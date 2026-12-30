import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

/** Two programs writing one saved database can ruin it, so the second one stops before opening it. */
export function claimFolder(folder: string) {
  const file = `${folder}.lock`;
  const held = () => {
    try {
      const pid = Number(readFileSync(file, "utf8"));
      // A leftover file is harmless: only a household program that is still running counts.
      return pid !== process.pid && execFileSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" }).match(/household\/(server|restore)\.ts/) ? pid : undefined;
    } catch {
      return undefined;
    }
  };
  const pid = held();
  if (pid) throw new Error(`These records are already open in another household service (process ${pid}). Stop that one first, with Ctrl+C in its tab.`);
  writeFileSync(file, String(process.pid));
}
