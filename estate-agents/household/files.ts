// Photos and PDFs attached to a record. The records hold the list; storage.ts holds the files.
import { randomUUID } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db.ts";
import * as s from "./schema.ts";
import type { Storage, Store } from "./storage.ts";
import { base, live, own, Refused, type Who } from "./store.ts";

export const MOST_BYTES = 10 * 1024 * 1024;

let storage: Storage = { write: null, read: {} };
export const useStorage = (chosen: Storage) => void (storage = chosen);

export const fileActions = {
  add_file: z.strictObject({ recordType: z.enum(["asset", "entry", "plan", "vendor"]), recordId: z.string().min(1), name: z.string().trim().min(1).max(200), data: z.base64("That file didn't come through whole.").max(Math.ceil(MOST_BYTES / 3) * 4, "Files can be up to 10 MB.") }),
  remove_file: z.strictObject({ fileId: z.string().min(1) }),
  open_file: z.strictObject({ fileId: z.string().min(1) }),
  view_files: z.strictObject({}),
} as const;

/** What kind of file it really is, from how it starts, whatever it is called. */
export function kindOf(bytes: Buffer) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return "image/png";
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (bytes.toString("latin1", 0, 5) === "%PDF-") return "application/pdf";
  return null;
}

const damaged = () => new Refused("That photo looks damaged, so its location couldn't be removed. It wasn't saved.");

/** Which way up the photo goes, from its Exif block. It is the one detail that is kept. */
function orientationOf(exif: Buffer) {
  if (exif.toString("latin1", 0, 6) !== "Exif\0\0") return 1;
  const t = exif.subarray(6), little = t.toString("latin1", 0, 2) === "II";
  const u16 = (at: number) => (at + 2 > t.length ? 0 : little ? t.readUInt16LE(at) : t.readUInt16BE(at));
  const first = t.length < 8 ? 0 : little ? t.readUInt32LE(4) : t.readUInt32BE(4);
  for (let i = 0; i < u16(first); i++) if (u16(first + 2 + 12 * i) === 0x0112) return u16(first + 10 + 12 * i);
  return 1;
}

const onlyOrientation = (way: number) => Buffer.from([0xff, 0xe1, 0, 34, ...Buffer.from("Exif\0\0MM\0*", "latin1"), 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, way, 0, 0, 0, 0, 0, 0]);

function cleanJpeg(b: Buffer) {
  const keep: Buffer[] = [];
  let at = 2, way = 1;
  while (at + 4 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1]!;
    // From here on it is the picture itself.
    if (marker === 0xda) {
      // Anything after the end of the picture, such as a second picture some phones add, is left behind.
      const end = b.indexOf(Buffer.from([0xff, 0xd9]), at);
      return Buffer.concat([b.subarray(0, 2), ...(way > 1 && way <= 8 ? [onlyOrientation(way)] : []), ...keep, b.subarray(at, end < 0 ? b.length : end + 2)]);
    }
    const next = at + 2 + b.readUInt16BE(at + 2);
    if (next <= at + 3 || next > b.length) throw damaged();
    const segment = b.subarray(at, next);
    if (marker === 0xe1) way = way > 1 ? way : orientationOf(segment.subarray(4));
    // Kept: what's needed to draw it (tables, JFIF, colour profile, Adobe). Dropped: Exif, XMP, IPTC, comments and the rest.
    else if (marker === 0xfe || (marker >= 0xe0 && marker <= 0xef && !(marker === 0xe0 || marker === 0xee || (marker === 0xe2 && segment.toString("latin1", 4, 15) === "ICC_PROFILE")))) { /* dropped */ }
    else keep.push(segment);
    at = next;
  }
  throw damaged();
}

function cleanPng(b: Buffer) {
  const keep: Buffer[] = [b.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= b.length) {
    const next = at + 12 + b.readUInt32BE(at), type = b.toString("latin1", at + 4, at + 8);
    if (next > b.length) throw damaged();
    if (!["eXIf", "tEXt", "iTXt", "zTXt", "tIME"].includes(type)) keep.push(b.subarray(at, next));
    if (type === "IEND") return Buffer.concat(keep);
    at = next;
  }
  throw damaged();
}

function cleanWebp(b: Buffer) {
  const keep: Buffer[] = [];
  let at = 12;
  while (at + 8 <= b.length) {
    const size = b.readUInt32LE(at + 4), next = at + 8 + size + (size % 2), type = b.toString("latin1", at, at + 4);
    if (at + 8 + size > b.length) throw damaged();
    if (type !== "EXIF" && type !== "XMP ") {
      const chunk = Buffer.from(b.subarray(at, Math.min(next, b.length)));
      // Says which extras follow; Exif and XMP no longer do.
      if (type === "VP8X") chunk[8] = chunk[8]! & ~0x0c;
      keep.push(chunk);
    }
    at = next;
  }
  const body = Buffer.concat([Buffer.from("WEBP"), ...keep]);
  const head = Buffer.alloc(8);
  head.write("RIFF");
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

/** A copy of a photo without where and with what it was taken. A PDF is kept as it is. */
export const clean = (bytes: Buffer, mime: string) => (mime === "image/jpeg" ? cleanJpeg(bytes) : mime === "image/png" ? cleanPng(bytes) : mime === "image/webp" ? cleanWebp(bytes) : bytes);

const TABLES = { asset: s.assets, entry: s.timeline, plan: s.renewals, vendor: s.vendors } as const;

const storeOf = (key: string): [Store, string] => {
  const [kind, name] = key.split(":") as [Store["kind"], string];
  const store = storage.read[kind];
  if (!store) throw new Refused("That file is kept in the bucket, which isn't set up for this start.", 409);
  return [store, name];
};

const reach = (what: string) => (error: unknown) => {
  console.error("[files]", error);
  throw new Refused(`The file couldn't be ${what}. Try again.`, 502);
};

export const listFiles = (db: Db, who: Who) =>
  db.select({ id: s.files.id, recordType: s.files.recordType, recordId: s.files.recordId, name: s.files.name, mime: s.files.mime, size: s.files.size }).from(s.files).where(live(s.files, who)).orderBy(asc(s.files.createdAt));

export async function showFiles(db: Db, who: Who, name: "view_files" | "open_file", input: unknown) {
  if (name === "view_files") return { canAttach: who.role === "manager" && storage.write !== null, canRemove: who.role === "manager", keptIn: storage.write?.kind ?? null, files: await listFiles(db, who) };
  const file = await own(db, s.files, who, fileActions.open_file.parse(input).fileId, "file");
  const [store, key] = storeOf(file.storageKey);
  return { name: file.name, mime: file.mime, data: (await store.get(key).catch(reach("opened"))).toString("base64") };
}

export async function addFile(db: Db, who: Who, input: unknown) {
  if (who.role !== "manager") throw new Refused("Only the manager can change this.", 403);
  if (!storage.write) throw new Refused("Attaching files isn't set up.", 409);
  const checked = fileActions.add_file.safeParse(input);
  if (!checked.success) throw new Refused(checked.error.issues.map((i) => i.message).join(" "));
  const { recordType, recordId, name, data } = checked.data;
  await own(db, TABLES[recordType], who, recordId, "record");
  const given = Buffer.from(data, "base64");
  if (given.length > MOST_BYTES) throw new Refused("Files can be up to 10 MB.");
  const mime = kindOf(given);
  if (!mime) throw new Refused("Only JPEG, PNG and WebP photos and PDF files can be attached.");
  const bytes = clean(given, mime);
  // A random name, so the bucket says nothing about the home, a person or the file.
  const store = storage.write, key = randomUUID();
  await store.put(key, bytes, mime).catch(reach("saved"));
  try {
    const [row] = await db.insert(s.files).values({ ...base(who), recordType, recordId, name, mime, size: bytes.length, storageKey: `${store.kind}:${key}` }).returning({ id: s.files.id });
    return { id: row!.id, said: `Attached: ${name}.` };
  } catch (error) {
    await store.remove(key).catch(() => {});
    throw error;
  }
}

export async function removeFile(db: Db, who: Who, input: unknown) {
  if (who.role !== "manager") throw new Refused("Only the manager can change this.", 403);
  const file = await own(db, s.files, who, fileActions.remove_file.parse(input).fileId, "file");
  const [store, key] = storeOf(file.storageKey);
  await store.remove(key).catch(reach("removed"));
  await db.update(s.files).set({ archivedAt: sql`now()` }).where(and(eq(s.files.id, file.id), live(s.files, who)));
  return { id: file.id, said: `Removed: ${file.name}.` };
}
