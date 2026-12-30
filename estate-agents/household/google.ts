// The few Google Calendar calls Estate OS needs. Ported from the lgas-google-calendar plugin (same author):
// service-account sign-in, a cached token, and repeat-safe writes. Reading differs on purpose: it asks only for
// busy times, so event names and details never reach this computer.
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, relative, resolve } from "node:path";

const API = "https://www.googleapis.com/calendar/v3";
// Fixed here, not taken from the key file, so an altered file can't send the sign-in somewhere else.
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const READ = "https://www.googleapis.com/auth/calendar.events.freebusy";
const WRITE = "https://www.googleapis.com/auth/calendar.events";

export type Busy = { start: Date; end: Date };
export type VisitEvent = { id: string; title: string; start: Date; end: Date };
export type Google = {
  email: string;
  busyTimes(calendars: string[], from: Date, to: Date): Promise<Busy[]>;
  saveEvent(calendar: string, event: VisitEvent): Promise<void>;
  deleteEvent(calendar: string, id: string): Promise<void>;
};

export type CalendarSettings = { keyFile: string; busy: string[]; visits?: string };

/** Reads the calendar settings, or returns undefined if no calendar is connected. */
export function calendarSettings(env: Record<string, string | undefined> = process.env): CalendarSettings | undefined {
  const keyFile = env.GOOGLE_SERVICE_ACCOUNT_FILE?.trim();
  const busy = (env.GOOGLE_BUSY_CALENDARS ?? "").split(",").map((id) => id.trim()).filter(Boolean);
  const visits = env.GOOGLE_VISITS_CALENDAR?.trim() || undefined;
  if (!keyFile && !busy.length && !visits) return undefined;
  if (!keyFile) throw new Error("GOOGLE_SERVICE_ACCOUNT_FILE is not set. It is the path to the service account's key file.");
  if (!busy.length) throw new Error("GOOGLE_BUSY_CALENDARS is not set. It lists the calendars to check, separated by commas.");
  return { keyFile, busy, visits };
}

/** Messages from here never include the key. */
export function readKey(file: string): { email: string; key: string } {
  const path = resolve(file.replace(/^~(?=\/)/, homedir()));
  const inside = relative(process.cwd(), path);
  if (!inside.startsWith("..") && !isAbsolute(inside)) throw new Error("Keep the Google key file outside this project's folder, so it can't be committed by mistake.");
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    throw new Error(`The Google key file can't be read (${(error as NodeJS.ErrnoException).code ?? "unknown"}).`);
  }
  let found: { client_email?: unknown; private_key?: unknown } | null = null;
  try {
    found = JSON.parse(text);
  } catch {}
  if (typeof found?.client_email !== "string" || typeof found.private_key !== "string") throw new Error("The Google key file isn't a service account key. It should be the JSON file Google gave you.");
  return { email: found.client_email, key: found.private_key };
}

const base64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const reason = async (response: Response) => {
  const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
  return `${response.status} ${(body?.error?.message ?? response.statusText).slice(0, 200)}`.trim();
};

/** `request` is swapped for a stand-in when testing. `canWrite` asks Google for no more access than is needed. */
export function google(account: { email: string; key: string }, { canWrite = false, request = fetch }: { canWrite?: boolean; request?: typeof fetch } = {}): Google {
  let token: { value: string; until: number } | undefined;

  async function signIn() {
    if (token && token.until > Date.now() + 60_000) return token.value;
    const now = Math.floor(Date.now() / 1000);
    const claims = `${base64({ alg: "RS256", typ: "JWT" })}.${base64({ iss: account.email, scope: canWrite ? `${READ} ${WRITE}` : READ, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
    let signature: string;
    try {
      signature = createSign("RSA-SHA256").update(claims).sign(account.key, "base64url");
    } catch {
      throw new Error("The private key in the Google key file isn't usable.");
    }
    const response = await request(TOKEN_URL, { method: "POST", signal: AbortSignal.timeout(15_000), body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${claims}.${signature}` }) });
    if (!response.ok) throw new Error(`Google refused the sign-in (${response.status}). The key may have been deleted or turned off.`);
    const body = (await response.json()) as { access_token: string; expires_in?: number };
    token = { value: body.access_token, until: Date.now() + (body.expires_in ?? 3600) * 1000 };
    return token.value;
  }

  const call = async (method: string, path: string, body?: object) =>
    request(`${API}${path}`, { method, signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${await signIn()}`, ...(body && { "content-type": "application/json" }) }, ...(body && { body: JSON.stringify(body) }) });
  const events = (calendar: string) => `/calendars/${encodeURIComponent(calendar)}/events`;

  return {
    email: account.email,

    async busyTimes(calendars, from, to) {
      const busy: Busy[] = [];
      // Asked for a month at a time, because Google doesn't say how long a range it allows.
      for (let start = from.getTime(); start < to.getTime(); start += 30 * 86_400_000) {
        const end = Math.min(start + 30 * 86_400_000, to.getTime());
        const response = await call("POST", "/freeBusy", { timeMin: new Date(start).toISOString(), timeMax: new Date(end).toISOString(), items: calendars.map((id) => ({ id })) });
        if (!response.ok) throw new Error(`Google couldn't give busy times: ${await reason(response)}`);
        const found = ((await response.json()) as { calendars?: Record<string, { errors?: { reason: string }[]; busy?: { start: string; end: string }[] }> }).calendars ?? {};
        for (const [i, id] of calendars.entries()) {
          // A calendar that can't be read must never look like a free one.
          const problem = !found[id] ? "missing from the answer" : found[id].errors?.[0]?.reason;
          if (problem) throw new Error(`Calendar ${i + 1} of ${calendars.length} can't be read (${problem}). Check its id, and that it is shared with ${account.email}.`);
          for (const b of found[id]!.busy ?? []) busy.push({ start: new Date(b.start), end: new Date(b.end) });
        }
      }
      if (busy.some((b) => Number.isNaN(b.start.getTime()) || Number.isNaN(b.end.getTime()))) throw new Error("Google sent a busy time that can't be read.");
      return busy;
    },

    async saveEvent(calendar, { id, title, start, end }) {
      const body = { id, status: "confirmed", summary: title, description: "Booked in Estate OS. Changes made here are not read back.", // Shown as free: otherwise a visit sent to a calendar we also read would come back as busy, and block itself from being moved.
        transparency: "transparent", start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } };
      let response = await call("POST", events(calendar), body);
      // The id is already there, from a retry or an earlier time: overwrite it, so there is never a second copy.
      if (response.status === 409) response = await call("PUT", `${events(calendar)}/${id}`, body);
      if (!response.ok) throw new Error(`Google couldn't save the visit: ${await reason(response)}`);
    },

    async deleteEvent(calendar, id) {
      const response = await call("DELETE", `${events(calendar)}/${id}`);
      if (!response.ok && response.status !== 404 && response.status !== 410) throw new Error(`Google couldn't remove the visit: ${await reason(response)}`);
    },
  };
}
