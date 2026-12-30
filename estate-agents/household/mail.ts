// Brings the vendors' emails in from Gmail. Sending is not here: it happens only at the moment a manager approves.
import { and, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "./db.ts";
import { madeUp, setMailbox, type Gmail, type Mailbox } from "./gmail.ts";
import { saveEmail, type Extract } from "./intake.ts";
import * as s from "./schema.ts";

const MINUTE = 60_000;
const DAYS_BACK = 14;
/** Each email takes a model call, so a full mailbox can't hold up the Chief of Staff for long. */
const AT_ONCE = 5;

/** Emails the search found that aren't from a vendor after all. Remembered, so they aren't read again every minute. */
const notVendors = new Set<string>();

/** Reads only emails from this household's own vendors. Everything else in the mailbox is left alone. */
export async function readVendorEmails(db: Db, householdId: string, client: Gmail, extract?: Extract) {
  const vendors = await db.select({ email: s.vendors.email }).from(s.vendors).where(and(eq(s.vendors.householdId, householdId), isNull(s.vendors.archivedAt), isNotNull(s.vendors.email)));
  const addresses = new Set(vendors.map((v) => v.email!.toLowerCase()).filter((a) => !madeUp(a) && a !== client.address.toLowerCase()));
  if (!addresses.size) return 0;
  const ids = await client.recent([...addresses], DAYS_BACK);
  if (!ids.length) return 0;
  const key = (id: string) => `gmail:${id}`;
  const known = new Set((await db.select({ id: s.messages.deliveryId }).from(s.messages).where(and(eq(s.messages.householdId, householdId), inArray(s.messages.deliveryId, ids.map(key))))).map((m) => m.id));
  let count = 0;
  // Oldest first, as they arrived.
  for (const id of ids.filter((id) => !known.has(key(id)) && !notVendors.has(id)).reverse().slice(0, AT_ONCE)) {
    const mail = await client.read(id);
    // Gmail's search is loose, so the exact address is checked again here.
    if (!mail || !addresses.has(mail.from)) { notVendors.add(id); continue; }
    await saveEmail(db, householdId, { from: mail.from, senderVerified: mail.verified, subject: mail.subject, body: mail.body, deliveryId: key(id) }, extract);
    count++;
  }
  return count;
}

/** Emails whose sending ended without a clear answer: marked sent once a copy turns up in Gmail's Sent folder. */
export async function settleSends(db: Db, householdId: string, client: Gmail) {
  const open = await db.select().from(s.messages).where(and(eq(s.messages.householdId, householdId), eq(s.messages.status, "sending"), lt(s.messages.decidedAt, sql`now() - interval '1 minute'`)));
  for (const m of open) {
    const sentId = await client.findSent({ id: m.id, to: m.address, subject: m.subject, body: m.body }, new Date(m.decidedAt!));
    if (sentId) await db.update(s.messages).set({ status: "sent", sentAt: sql`now()`, sentId, updatedAt: sql`now()` }).where(and(eq(s.messages.id, m.id), eq(s.messages.status, "sending")));
  }
}

export async function connectMail(db: Db, userId: string, client: Gmail, { every = MINUTE, extract }: { every?: number; extract?: Extract } = {}) {
  const [member] = await db.select({ householdId: s.members.householdId }).from(s.members).where(and(eq(s.members.userId, userId), isNull(s.members.archivedAt)));
  if (!member) throw new Error("There is no household to connect a mailbox to.");
  const { householdId } = member;
  const box: Mailbox = { client };
  setMailbox(householdId, box);
  let running = false;
  const step = async () => {
    if (running) return;
    running = true;
    try {
      await settleSends(db, householdId, client);
      const n = await readVendorEmails(db, householdId, client, extract);
      if (n) console.log(`[mail] ${n} vendor email(s) came in`);
      box.lastRead = new Date();
      delete box.problem;
    } catch (error) {
      if (!box.problem) console.error(`[mail] ${(error as Error).message}`);
      box.problem = (error as Error).message;
    } finally {
      running = false;
    }
  };
  // Not waited for: reading emails can take a while, and the service should be ready before that.
  const first = step();
  const timer = setInterval(step, every);
  timer.unref();
  return { first, step, stop: () => { clearInterval(timer); setMailbox(householdId); } };
}
