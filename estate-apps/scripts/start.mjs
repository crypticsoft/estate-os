// Starts all of Estate OS with one command and stops it all with Ctrl+C:
// the household records, the agents and the app. "pnpm start --simulated" uses the made-up Harbor House,
// and "pnpm start --home \"Name\"" an empty test home of your own (add --time-zone to choose its time zone).
// The agents run as a built program, because in development mode they forget every conversation when they stop.
// The app runs in development mode: agent-native's built version won't start without a Postgres server.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { connect } from "node:net";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

const apps = resolve(import.meta.dirname, "..");
const agents = resolve(process.env.ESTATE_AGENTS ?? `${apps}/../estate-agents`);
// Which home to open. The records service reads these, and refuses anything it doesn't know.
const options = process.argv.slice(2);
const simulated = options.includes("--simulated");
const test = options.includes("--home") ? options[options.indexOf("--home") + 1] : undefined;
const settings = parseEnv(readFileSync(`${agents}/.env.local`, "utf8"));
const { PERSON_KEY, LOCAL_USER } = settings;
// The agents never get the key that approves things.
// Lets the app, and nothing else, talk to the agents. A new one each time, so it is never stored.
const APP_KEY = randomBytes(32).toString("hex");
const { PATH, HOME, TMPDIR, LANG, TERM } = process.env;

const PROGRAMS = [
  { name: "records", port: 4310, health: "/health", cwd: agents, run: ["node", "--env-file=.env.local", "household/server.ts", ...options], env: { ...process.env, HOUSEHOLD_PORT: "4310" } },
  { name: "agents", port: 2000, health: "/eve/v1/health", cwd: agents, build: ["node_modules/.bin/eve", "build"], run: ["node_modules/.bin/eve", "start", "--host", "127.0.0.1", "--port", "2000"], env: { ...settings, ...process.env, PERSON_KEY: "", INTAKE_KEY: "", R2_ACCESS_KEY_ID: "", R2_SECRET_ACCESS_KEY: "", APP_KEY, HOUSEHOLD_URL: "http://127.0.0.1:4310" } },
  {
    // The app can only reach this Mac, and gets only the settings listed here.
    name: "app", port: 8080, health: "/", cwd: `${apps}/apps/estate-os`,
    run: ["sandbox-exec", "-f", `${apps}/scripts/only-this-mac.sb`, "node_modules/.bin/agent-native", "dev", "--no-open", "--port", "8080", "--host", "127.0.0.1"],
    env: { PATH, HOME, TMPDIR, LANG, TERM, APP_KEY, PERSON_KEY, LOCAL_USER, HOUSEHOLD_URL: "http://127.0.0.1:4310", EVE_BASE_URL: "http://127.0.0.1:2000", PORT: "8080", AUTH_DISABLED: "true", DO_NOT_TRACK: "1", AGENT_NATIVE_TELEMETRY_DISABLED: "1" },
  },
];

const inUse = (port) => new Promise((done) => {
  const socket = connect(port, "127.0.0.1").once("connect", () => { socket.destroy(); done(true); }).once("error", () => done(false));
});
for (const { name, port } of PROGRAMS)
  if (await inUse(port)) {
    console.error(`Something is already running on port ${port}, which the ${name} need${name === "app" ? "s" : ""}. Stop it first, then try again.`);
    process.exit(1);
  }

const running = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  // Each program is stopped together with anything it started.
  const signal = (kind) => running.forEach((p) => { try { process.kill(-p.pid, kind); } catch { /* already gone */ } });
  signal("SIGTERM");
  setTimeout(() => { signal("SIGKILL"); process.exit(code); }, 4000);
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

for (const { name, port, health, cwd, build, run, env } of PROGRAMS) {
  console.log(`Starting the ${name}…`);
  if (build) {
    const { status, stdout, stderr } = spawnSync(build[0], build.slice(1), { cwd, env, encoding: "utf8" });
    if (status !== 0) { console.error(`The ${name} couldn't be built.\n${stdout ?? ""}${stderr ?? ""}`); stop(1); break; }
  }
  const [command, ...args] = run;
  const program = spawn(command, args, { cwd, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  running.push(program);
  for (const out of [program.stdout, program.stderr]) out.on("data", (text) => String(text).split("\n").forEach((line) => line.trim() && console.log(`[${name}] ${line}`)));
  program.on("error", (error) => { console.error(`The ${name} couldn't start: ${error.message}`); stop(1); });
  program.on("exit", () => { if (!stopping) { console.error(`The ${name} stopped, so everything else is stopping too.`); stop(1); } });
  const giveUp = Date.now() + 120_000;
  while (!stopping && !(await fetch(`http://127.0.0.1:${port}${health}`).then((r) => r.ok, () => false))) {
    if (Date.now() > giveUp) { console.error(`The ${name} didn't start in two minutes.`); stop(1); }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (stopping) break;
}
if (!stopping) console.log(`\nEstate OS${simulated ? " (simulated estate)" : test ? ` (test home "${test}")` : ""} is ready: http://127.0.0.1:8080/today\nPress Ctrl+C to stop everything.`);
