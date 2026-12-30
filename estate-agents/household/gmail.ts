// The few Gmail calls Estate OS needs: read the vendors' emails, send one approved email, and look in Sent.
// It asks Google for "read" and "send" only, so it can't change, move or delete anything in the mailbox.
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { z } from "zod";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";
export const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const SCOPES = ["https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/gmail.send"];
const MARK = "X-Estate-Os-Id";

export type Incoming = { id: string; from: string; verified: boolean; subject: string; body: string };
export type Outgoing = { id: string; to: string; subject: string; body: string };
export type Gmail = {
  address: string;
  /** Ids of recent emails from these addresses. */
  recent(from: string[], days: number): Promise<string[]>;
  /** One email, or undefined if who sent it can't be read. */
  read(id: string): Promise<Incoming | undefined>;
  send(mail: Outgoing): Promise<{ id: string }>;
  /** The sent copy of an email, looked for when a send ended without a clear answer. */
  findSent(mail: Outgoing, since: Date): Promise<string | undefined>;
};

/** Google clearly said no, so nothing was sent. Any other error while sending leaves it unknown. */
export class NotSent extends Error {}

// ---- Settings, all kept outside the project ----

const files = (clientFile: string) => {
  const client = resolve(clientFile.replace(/^~(?=\/)/, homedir()));
  const inside = relative(process.cwd(), client);
  if (!inside.startsWith("..") && !isAbsolute(inside)) throw new Error("Keep the Gmail client file outside this project's folder, so it can't be committed by mistake.");
  return { client, token: `${dirname(client)}/gmail-token.json` };
};

/** Reads the "Desktop app" sign-in client that Google gave the manager. Messages from here never include the secret. */
export function readClient(clientFile: string) {
  let found: { installed?: { client_id?: unknown; client_secret?: unknown } } | undefined;
  try {
    found = JSON.parse(readFileSync(files(clientFile).client, "utf8"));
  } catch {
    throw new Error("The Gmail client file is missing or can't be read. It is the JSON file from Google Cloud.");
  }
  const { client_id: id, client_secret: secret } = found?.installed ?? {};
  if (typeof id !== "string" || typeof secret !== "string") throw new Error('The Gmail client file isn\'t for a "Desktop app" sign-in client.');
  return { id, secret };
}

const saved = z.object({ address: z.email(), refresh: z.string().min(1) });
export type Saved = z.infer<typeof saved>;

export function saveSignIn(clientFile: string, value: Saved) {
  const { token } = files(clientFile);
  writeFileSync(token, JSON.stringify(value), { mode: 0o600 });
  chmodSync(token, 0o600);
}
export function readSignIn(clientFile: string): Saved | undefined {
  const { token } = files(clientFile);
  if (!existsSync(token)) return undefined;
  try {
    return saved.parse(JSON.parse(readFileSync(token, "utf8")));
  } catch {
    throw new Error("The saved Gmail sign-in can't be read. Run npm run mail:connect again.");
  }
}
export const forgetSignIn = (clientFile: string) => rmSync(files(clientFile).token, { force: true });

// ---- Reading ----

type Part = { mimeType?: string; filename?: string; headers?: { name: string; value: string }[]; body?: { data?: string }; parts?: Part[] };

/** The one address in a From line. Undefined if there are several, or none that can be trusted to be the address. */
export function addressOf(from: string): string | undefined {
  const outside = from.replace(/"(?:[^"\\]|\\.)*"/g, "").trim();
  const address = /^[^<>,]*<([^<>\s]+)>$/.exec(outside)?.[1] ?? (/[<>,\s]/.test(outside) ? "" : outside);
  return z.email().safeParse(address).success ? address.toLowerCase() : undefined;
}

/**
 * Whether Google confirmed the email really came from the domain it says. Only the first result counts:
 * Google adds its own at the top, and anything lower down could have been written by the sender.
 */
export function senderVerified(results: string | undefined, address: string) {
  // Quoted text goes first: a sender chooses some of it, and could hide a fake result inside.
  const unquoted = (results ?? "").replace(/"(?:[^"\\]|\\.)*"/g, "");
  if (unquoted.includes('"')) return false;
  const [by = "", ...checks] = unquoted.replace(/\([^()]*\)/g, " ").toLowerCase().split(";").map((part) => part.trim());
  if (by !== "mx.google.com") return false;
  const domain = address.split("@")[1]!;
  const ours = (d?: string) => Boolean(d) && (domain === d || domain.endsWith(`.${d}`));
  return checks.some((check) =>
    /^dmarc=pass\b/.test(check) ? ours(/\bheader\.from=(\S+)/.exec(check)?.[1])
    : /^dkim=pass\b/.test(check) ? (/\bheader\.(?:i=\S*@|d=)(\S+)/.exec(check)?.[1] === domain) : false);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'", apos: "'" };
const plain = (html: string) => html
  .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, "").replace(/<!--[\s\S]*?-->/g, "")
  .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n").replace(/<[^>]*>/g, "")
  .replace(/&(#?\w+);/g, (all, name: string) => ENTITIES[name.toLowerCase()] ?? all).replace(/[ \t]+/g, " ").replace(/\s*\n\s*\n\s*/g, "\n\n").trim();

export function readParts(top: Part) {
  const all: Part[] = [];
  const walk = (part: Part) => { all.push(part); part.parts?.forEach(walk); };
  walk(top);
  const text = (type: string) => all.filter((p) => p.mimeType === type && !p.filename && p.body?.data).map((p) => Buffer.from(p.body!.data!, "base64url").toString("utf8")).join("\n").trim();
  const attached = all.filter((p) => p.filename).map((p) => p.filename!.slice(0, 100));
  const body = text("text/plain") || plain(text("text/html"));
  return `${body.slice(0, 45_000)}${attached.length ? `\n\n[Attached, open in Gmail to see: ${attached.slice(0, 10).join(", ")}]` : ""}`;
}

// ---- Writing ----

const oneLine = (text: string) => text.replace(/[\r\n]+/g, " ").trim();
/** Splits on whole characters, because one encoded word may hold only 75 characters. */
const encoded = (text: string) => {
  const words: string[] = [""];
  for (const char of text) Buffer.byteLength(words.at(-1)! + char) > 42 ? words.push(char) : (words[words.length - 1] += char);
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w).toString("base64")}?=`).join("\r\n ");
};

/** Plain text to exactly one address. */
export function compose(from: string, mail: Outgoing) {
  if (!z.email().safeParse(mail.to).success) throw new NotSent("That vendor's email address isn't valid.");
  return [
    `From: ${from}`, `To: ${mail.to}`, `Subject: ${encoded(oneLine(mail.subject))}`, `${MARK}: ${oneLine(mail.id)}`,
    "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "",
    Buffer.from(mail.body.replace(/\r?\n/g, "\r\n")).toString("base64").replace(/.{76}/g, "$&\r\n"),
  ].join("\r\n");
}

/** `request` is swapped for a stand-in when testing. */
export function gmail(client: { id: string; secret: string }, signIn: Saved, request: typeof fetch = fetch): Gmail {
  let token: { value: string; until: number } | undefined;
  async function access() {
    if (token && token.until > Date.now() + 60_000) return token.value;
    const response = await request(TOKEN_URL, { method: "POST", signal: AbortSignal.timeout(10_000), body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: signIn.refresh, client_id: client.id, client_secret: client.secret }) });
    if (!response.ok) throw new Error(response.status < 500 ? "Gmail needs you to sign in again. Run npm run mail:connect." : `Google couldn't be reached (${response.status}).`);
    const body = (await response.json()) as { access_token: string; expires_in?: number };
    token = { value: body.access_token, until: Date.now() + (body.expires_in ?? 3600) * 1000 };
    return token.value;
  }
  const refusal = async (response: Response) => {
    const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    return `Gmail said no (${response.status}${body?.error?.message ? `: ${body.error.message.slice(0, 160)}` : ""}).`;
  };
  async function get<T>(path: string, query: [string, string][] = []) {
    const response = await request(`${API}${path}?${new URLSearchParams(query)}`, { signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${await access()}` } });
    if (!response.ok) throw new Error(await refusal(response));
    return (await response.json()) as T;
  }
  const search = async (q: string) => ((await get<{ messages?: { id: string }[] }>("/messages", [["q", q], ["maxResults", "50"]])).messages ?? []).map((m) => m.id);
  const header = (part: Part, name: string) => part.headers?.filter((h) => h.name.toLowerCase() === name.toLowerCase()).map((h) => h.value) ?? [];

  return {
    address: signIn.address,

    async recent(from, days) {
      const found: string[] = [];
      // A few at a time, so the search never gets too long. Gmail leaves out spam and trash by itself.
      for (let i = 0; i < from.length; i += 20) found.push(...(await search(`from:(${from.slice(i, i + 20).join(" OR ")}) newer_than:${days}d -in:sent`)));
      return [...new Set(found)];
    },

    async read(id) {
      const { payload } = await get<{ payload?: Part }>(`/messages/${encodeURIComponent(id)}`, [["format", "full"]]);
      const senders = payload ? header(payload, "From") : [];
      const from = senders.length === 1 ? addressOf(senders[0]!) : undefined;
      if (!payload || !from) return undefined;
      return { id, from, verified: senderVerified(header(payload, "Authentication-Results")[0], from), subject: oneLine(header(payload, "Subject")[0] ?? "").slice(0, 300) || "(no subject)", body: readParts(payload) };
    },

    async send(mail) {
      const raw = Buffer.from(compose(signIn.address, mail)).toString("base64url");
      const bearer = await access().catch((error: Error) => { throw new NotSent(error.message); });
      const response = await request(`${API}/messages/send`, { method: "POST", signal: AbortSignal.timeout(20_000), headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" }, body: JSON.stringify({ raw }) });
      if (response.ok) return (await response.json()) as { id: string };
      const why = await refusal(response);
      throw response.status < 500 && response.status !== 408 ? new NotSent(why) : new Error(why);
    },

    async findSent(mail, since) {
      for (const id of await search(`in:sent to:${mail.to} after:${Math.floor(since.getTime() / 1000) - 60}`)) {
        const { payload } = await get<{ payload?: Part }>(`/messages/${encodeURIComponent(id)}`, [["format", "metadata"], ["metadataHeaders", MARK], ["metadataHeaders", "Subject"]]);
        // The subject counts too, in case Gmail dropped our mark. Better to believe it was sent than to send it twice.
        if (payload && (header(payload, MARK).includes(mail.id) || header(payload, "Subject")[0]?.replace(/\s+/g, " ") === oneLine(mail.subject).replace(/\s+/g, " "))) return id;
      }
      return undefined;
    },
  };
}

// ---- Which households have a mailbox ----

export type Mailbox = { client: Gmail; lastRead?: Date; problem?: string };
const mailboxes = new Map<string, Mailbox>();
export const mailboxOf = (householdId: string) => mailboxes.get(householdId);
export const setMailbox = (householdId: string, box?: Mailbox) => void (box ? mailboxes.set(householdId, box) : mailboxes.delete(householdId));

/** Addresses that can't exist, such as the made-up vendors'. */
export const madeUp = (address: string) => /\.(test|example|invalid|localhost)$/i.test(address);
