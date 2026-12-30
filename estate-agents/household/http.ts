import { createServer, type IncomingMessage } from "node:http";
import { timingSafeEqual } from "node:crypto";
import type { Db } from "./db.ts";
import { receiveEmail } from "./intake.ts";
import { describeRequest, householdToday, receiptFor, Refused, runAsAgent, runAsPerson, savedFor } from "./store.ts";

const secret = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Run "npm run setup" first.`);
  return Buffer.from(`Bearer ${value}`);
};
// Separate keys: the agents' key can't approve anything.
const keys = { agent: secret("AGENT_KEY"), describe: secret("AGENT_KEY"), receipt: secret("AGENT_KEY"), saved: secret("AGENT_KEY"), today: secret("AGENT_KEY"), person: secret("PERSON_KEY"), intake: secret("INTAKE_KEY") };

async function body(req: IncomingMessage, most = 200_000) {
  let text = "";
  for await (const chunk of req) if ((text += chunk).length > most) throw new Refused("Too large.", 413);
  try {
    return JSON.parse(text || "{}") as unknown;
  } catch {
    throw new Refused("Not valid JSON.");
  }
}

/** The local HTTP door to the household. `db` is a function so tests can swap in a fresh household. */
export function household(db: () => Db) {
  return createServer(async (req, res) => {
    const reply = (status: number, value: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    try {
      const [, kind, name = ""] = new URL(req.url ?? "/", "http://local").pathname.split("/");
      if (kind === "health") return reply(200, { ok: true });
      const key = keys[kind as keyof typeof keys];
      const given = Buffer.from(req.headers.authorization ?? "");
      if (req.method !== "POST" || !key || given.length !== key.length || !timingSafeEqual(given, key)) return reply(401, { error: "Not allowed." });
      // A file of up to 10 MB arrives as text, a third larger. Only a person can send one.
      const input = await body(req, kind === "person" && name === "add_file" ? 14_100_000 : undefined);
      const user = String(req.headers["x-user"] ?? "");
      const turn = String(req.headers["x-turn"] ?? "") || undefined;
      if (kind === "agent") return reply(200, { today: await householdToday(db(), user), result: await runAsAgent(db(), String(req.headers["x-helper"]), user, name, input, turn) });
      if (kind === "receipt") return reply(200, { result: await receiptFor(db(), user, turn ?? "") });
      if (kind === "saved") return reply(200, { result: await savedFor(db(), user, turn ?? "") });
      if (kind === "today") return reply(200, { result: await householdToday(db(), user) });
      if (kind === "describe") return reply(200, { result: await describeRequest(db(), String(req.headers["x-helper"]), user, name, input) });
      if (kind === "person") return reply(200, { result: await runAsPerson(db(), user, name, input) });
      return reply(200, { result: await receiveEmail(db(), input) });
    } catch (error) {
      if (error instanceof Refused) return reply(error.status, { error: error.message });
      console.error(error);
      return reply(500, { error: "The household service had a problem." });
    }
  });
}
