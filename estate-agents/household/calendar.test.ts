import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { calendarDoubt, connectCalendar, readBusyTimes, sendVisits } from "./calendar.ts";
import { openDb, type Db } from "./db.ts";
import { calendarSettings, google, readKey } from "./google.ts";
import * as s from "./schema.ts";
import { seed } from "./seed.ts";
import { at, nextMonday, plus } from "./simulate.ts";
import { describeRequest, runAsAgent } from "./store.ts";

const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const account = { email: "estate@test.iam.gserviceaccount.com", key: pair.privateKey.export({ type: "pkcs8", format: "pem" }) as string };
const [FAMILY, WORK, VISITS] = ["family@test", "work@test", "visits@group.test"];

/** A small stand-in for Google: calendars with busy times, saved events, and switchable failures. */
function fakeGoogle() {
  const state = { busy: { [FAMILY]: [], [WORK]: [] } as Record<string, { start: string; end: string }[]>, events: new Map<string, any>(), calls: [] as string[], scopes: [] as string[], fail: undefined as number | "network" | undefined };
  const json = (status: number, body: unknown = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status });
  const request = (async (url: string | URL | Request, init: RequestInit = {}) => {
    const { host, pathname } = new URL(String(url));
    state.calls.push(`${init.method} ${pathname}`);
    if (state.fail === "network") throw new TypeError("fetch failed");
    if (host === "oauth2.googleapis.com") {
      const [head, body, signature] = (init.body as URLSearchParams).get("assertion")!.split(".") as [string, string, string];
      assert.ok(createVerify("RSA-SHA256").update(`${head}.${body}`).verify(pair.publicKey, signature, "base64url"));
      const claims = JSON.parse(Buffer.from(body, "base64url").toString());
      assert.equal(claims.iss, account.email);
      state.scopes.push(claims.scope);
      return json(200, { access_token: "token-1", expires_in: 3600 });
    }
    assert.equal((init.headers as Record<string, string>).authorization, "Bearer token-1");
    if (state.fail) return json(state.fail, { error: { message: "no access" } });
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (pathname.endsWith("/freeBusy")) {
      const inside = (b: { start: string; end: string }) => b.end > body.timeMin && b.start < body.timeMax;
      return json(200, { calendars: Object.fromEntries(body.items.map(({ id }: { id: string }) => [id, state.busy[id] ? { busy: state.busy[id].filter(inside) } : { errors: [{ domain: "global", reason: "notFound" }], busy: [] }])) });
    }
    const id = pathname.split("/events/")[1] ?? body.id;
    // So a visit never comes back as busy time when one calendar is used for both.
    if (body) assert.equal(body.transparency, "transparent");
    if (init.method === "POST" && state.events.has(id)) return json(409);
    if (init.method === "DELETE") return json(state.events.delete(id) ? 204 : 410);
    assert.match(id, /^[a-v0-9]{5,1024}$/);
    state.events.set(id, body);
    return json(200, body);
  }) as typeof fetch;
  return { state, request };
}

let db: Db, home: Awaited<ReturnType<typeof seed>>, fake: ReturnType<typeof fakeGoogle>;
const monday = nextMonday();
const as = (name: string, input: unknown, user = "ann") => runAsAgent(db, "scheduling", user, name, input) as Promise<any>;
const book = (startTime: string) => as("schedule_visit", { ticketId: home.ticketId, date: monday, startTime });
const client = (canWrite = false) => google(account, { canWrite, request: fake.request });
const folder = mkdtempSync(join(tmpdir(), "estate-key-"));
after(() => rmSync(folder, { recursive: true }));

beforeEach(async () => {
  db = await openDb();
  home = await seed(db, { key: "a", userId: "ann", name: "Home A" });
  await seed(db, { key: "b", userId: "ben", name: "Home B" });
  fake = fakeGoogle();
});

test("a busy time in Google blocks that hour, without saying why, in this household only", async () => {
  fake.state.busy[FAMILY] = [{ start: at(monday, 9), end: at(monday, 11) }];
  fake.state.busy[WORK] = [{ start: at(monday, 10), end: at(monday, 12) }];
  assert.equal(await readBusyTimes(db, home.householdId, client(), [FAMILY, WORK]), 1, "overlapping times are joined");
  assert.equal((await as("check_availability", { from: monday })).open[0].startTime, "12:00");
  await assert.rejects(book("10:00"), (e: Error) => /not available/.test(e.message) && !/google|calendar|busy/i.test(e.message));
  assert.equal((await as("check_availability", { from: monday }, "ben")).open[0].startTime, "09:00");
});

test("a time freed in Google opens up again, and busy times from elsewhere are kept", async () => {
  await db.insert(s.busyTimes).values({ householdId: home.householdId, createdBy: "person", startsAt: at(monday, 9), endsAt: at(monday, 10) });
  fake.state.busy[FAMILY] = [{ start: at(monday, 10), end: at(monday, 11) }];
  await readBusyTimes(db, home.householdId, client(), [FAMILY]);
  await assert.rejects(book("10:00"));
  fake.state.busy[FAMILY] = [];
  await readBusyTimes(db, home.householdId, client(), [FAMILY]);
  await assert.rejects(book("09:00"));
  assert.equal((await book("10:00")).status, "scheduled");
});

test("a calendar that can't be read never looks free, and the last known times stay", async () => {
  fake.state.busy[FAMILY] = [{ start: at(monday, 9), end: at(monday, 17) }];
  await readBusyTimes(db, home.householdId, client(), [FAMILY]);
  await assert.rejects(readBusyTimes(db, home.householdId, client(), [FAMILY, "typo@test"]), /Calendar 2 of 2 can't be read \(notFound\).*shared with estate@test/);
  for (const fail of [403, 500, "network"] as const) {
    fake.state.fail = fail;
    await assert.rejects(readBusyTimes(db, home.householdId, client(), [FAMILY]));
  }
  await assert.rejects(book("10:00"), /not available/);
});

test("when Google can't be checked, the approval question says so", async () => {
  const ask = (date = monday) => describeRequest(db, "scheduling", "ann", "schedule_visit", { ticketId: home.ticketId, date, startTime: "10:00" });
  assert.doesNotMatch(await ask(), /Google/, "no calendar connected, nothing to say");
  fake.state.fail = "network";
  const link = await connectCalendar(db, "ann", client(), { busy: [FAMILY] });
  assert.match(await ask(), /Google calendar could not be checked/);
  assert.match((await as("check_availability", { from: monday })).warning, /could not be checked/);
  fake.state.fail = undefined;
  await readBusyTimes(db, home.householdId, client(), [FAMILY]);
  assert.doesNotMatch(await ask(), /Google/);
  assert.match(await ask(plus(monday, 200)), /too far ahead/);
  assert.match(calendarDoubt(home.householdId, undefined, Date.now() + 30 * 60_000)!, /could not be checked/);
  link.stop();
});

test("only times are asked for, and sign-in happens once with the least access", async () => {
  const reader = client();
  await readBusyTimes(db, home.householdId, reader, [FAMILY]);
  await readBusyTimes(db, home.householdId, reader, [FAMILY]);
  assert.deepEqual(fake.state.scopes, ["https://www.googleapis.com/auth/calendar.events.freebusy"]);
  assert.ok(fake.state.calls.every((c) => c === "POST /token" || c === "POST /calendar/v3/freeBusy"), "never lists events");
});

test("an approved visit is sent once, moves with the visit, and goes when it is skipped", async () => {
  const send = () => sendVisits(db, home.householdId, client(true), VISITS);
  assert.deepEqual(await send(), { sent: 0, removed: 0 });
  await book("10:00");
  assert.deepEqual(await send(), { sent: 1, removed: 0 });
  assert.deepEqual(await send(), { sent: 0, removed: 0 });
  await book("14:00");
  assert.deepEqual(await send(), { sent: 1, removed: 0 });
  assert.equal(fake.state.events.size, 1);
  const [event] = fake.state.events.values();
  assert.deepEqual([event.summary, event.start.dateTime, event.end.dateTime], ["Visit: Clean the gutters", at(monday, 14), at(monday, 15)]);
  assert.equal(event.attendees, undefined, "nobody is invited");
  await runAsAgent(db, "tickets", "ann", "close_ticket", { ticketId: home.ticketId, outcome: "skipped", note: "Not needed" });
  assert.deepEqual(await send(), { sent: 0, removed: 1 });
  assert.equal(fake.state.events.size, 0);
});

test("a failed send is tried again without making a second event", async () => {
  await book("10:00");
  fake.state.fail = 500;
  await assert.rejects(sendVisits(db, home.householdId, client(true), VISITS), /couldn't save the visit/);
  fake.state.fail = undefined;
  await sendVisits(db, home.householdId, client(true), VISITS);
  await db.delete(s.visitEvents); // as if the save worked but the reply was lost
  await sendVisits(db, home.householdId, client(true), VISITS);
  assert.equal(fake.state.events.size, 1);
});

test("a title with an access code or an absence is not sent", async () => {
  await db.update(s.tickets).set({ title: "Fix gate, gate code 4411" }).where(eq(s.tickets.id, home.ticketId));
  await book("10:00");
  await sendVisits(db, home.householdId, client(true), VISITS);
  assert.doesNotMatch(JSON.stringify([...fake.state.events.values()]), /4411|code/);
});

test("nothing is written to Google unless a visits calendar is named", async () => {
  await book("10:00");
  const link = await connectCalendar(db, "ann", client(), { busy: [FAMILY] });
  link.stop();
  assert.equal(fake.state.events.size, 0);
  assert.ok(!fake.state.calls.some((c) => c.includes("/events")));
});

test("settings are checked, and problems never show the key", () => {
  assert.equal(calendarSettings({}), undefined);
  assert.throws(() => calendarSettings({ GOOGLE_BUSY_CALENDARS: "a" }), /SERVICE_ACCOUNT_FILE/);
  assert.throws(() => calendarSettings({ GOOGLE_SERVICE_ACCOUNT_FILE: "k" }), /BUSY_CALENDARS/);
  assert.equal(calendarSettings({ GOOGLE_SERVICE_ACCOUNT_FILE: "k", GOOGLE_BUSY_CALENDARS: "a, b", GOOGLE_VISITS_CALENDAR: "b" })?.visits, "b");
  assert.throws(() => readKey("data/key.json"), /outside this project/);
  assert.throws(() => readKey(join(folder, "none.json")), /can't be read \(ENOENT\)/);
  const file = join(folder, "key.json");
  writeFileSync(file, '{"private_key":"SECRET-VALUE"');
  assert.throws(() => readKey(file), (e: Error) => /isn't a service account key/.test(e.message) && !/SECRET/.test(e.message));
  writeFileSync(file, JSON.stringify({ client_email: account.email, private_key: account.key }));
  assert.equal(readKey(file).email, account.email);
});
