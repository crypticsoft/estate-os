import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { openDb, type Db } from "./db.ts";
import { clean, kindOf, useStorage } from "./files.ts";
import { openTestHome } from "./homes.ts";
import * as s from "./schema.ts";
import { chooseStorage, folderStore, r2Store, sign } from "./storage.ts";
import { runAsAgent, runAsPerson } from "./store.ts";

let db: Db, assetId: string, folder: string;
const see = (name: string, input: unknown = {}) => runAsPerson(db, "ann", name, input) as Promise<any>;

// A tiny JPEG: an Exif block that says "turn me" and names a place, a comment, then the picture.
const exif = Buffer.concat([Buffer.from("Exif\0\0MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06\0\0\0\0\0\0PLACE-33.4N", "latin1")]);
const segment = (marker: number, body: Buffer) => Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
const photo = Buffer.concat([Buffer.from([0xff, 0xd8]), segment(0xe1, exif), segment(0xfe, Buffer.from("CAMERA-9")), segment(0xda, Buffer.from([1])), Buffer.from([1, 2, 3, 0xff, 0xd9]), Buffer.from("TRAILING-PLACE")]);

beforeEach(async () => {
  db = await openDb();
  await openTestHome(db, "ann", { slug: "blank", name: "Blank", timeZone: "America/Phoenix" });
  assetId = (await see("save_record", { type: "appliance", name: "Fridge" })).id;
  folder = mkdtempSync(join(tmpdir(), "files-"));
  const local = folderStore(folder);
  useStorage({ write: local, read: { local } });
});

test("a photo loses its place and camera, and keeps which way up it goes", () => {
  const out = clean(photo, "image/jpeg").toString("latin1");
  for (const gone of ["PLACE", "CAMERA", "TRAILING"]) assert.ok(!out.includes(gone), gone);
  assert.ok(out.includes("Exif\0\0MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06"));
  assert.equal(kindOf(Buffer.from("<svg>")), null);
});

test("a file is attached, opened, seen by name by the agents, and removed", async () => {
  const { id } = await see("add_file", { recordType: "asset", recordId: assetId, name: "label.jpg", data: photo.toString("base64") });
  const [key] = readdirSync(folder);
  assert.doesNotMatch(key!, /label|blank|ann/);
  const opened = await see("open_file", { fileId: id });
  assert.equal(opened.mime, "image/jpeg");
  assert.ok(!Buffer.from(opened.data, "base64").toString("latin1").includes("PLACE"));
  // The list of changes never holds the file itself.
  const logged = JSON.stringify(await db.select().from(s.auditLog));
  assert.ok(logged.includes("label.jpg") && !logged.includes(photo.toString("base64").slice(0, 24)));
  const asset = (await runAsAgent(db, "assets", "ann", "get_asset", { assetId })) as any;
  assert.deepEqual(asset.files, ["label.jpg"]);
  await see("remove_file", { fileId: id });
  assert.deepEqual([readdirSync(folder), (await see("view_files")).files], [[], []]);
  await assert.rejects(see("open_file", { fileId: id }), /No file has/);
});

test("nothing can be attached until a setting turns it on", async () => {
  useStorage(chooseStorage({}, { folder: "data/homes/blank", home: "Blank" }));
  assert.equal((await see("view_files")).canAttach, false);
  await assert.rejects(see("add_file", { recordType: "asset", recordId: assetId, name: "a.jpg", data: photo.toString("base64") }), /isn't set up/);
  const keys = { R2_ACCOUNT_ID: "a", R2_BUCKET: "b", R2_ACCESS_KEY_ID: "c", R2_SECRET_ACCESS_KEY: "d", R2_HOME: "Lake House" };
  assert.deepEqual(["Lake House", "Blank", undefined].map((home) => chooseStorage(keys, { folder: "data/homes/x", home }).write?.kind ?? null), ["r2", null, "r2"]);
});

test("the bucket is signed the way Amazon's worked example is", async () => {
  const headers = sign({ method: "GET", url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"), headers: { range: "bytes=0-9" }, body: Buffer.alloc(0), accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1", at: new Date("2013-05-24T00:00:00Z") });
  assert.match(headers.authorization, /Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
  const asked: string[] = [];
  const store = r2Store({ accountId: "acct", bucket: "home", accessKeyId: "k", secretAccessKey: "s" }, (async (url: URL, init: RequestInit) => (asked.push(`${init.method} ${url}`), new Response("ok"))) as typeof fetch);
  await store.put("abc", Buffer.from("x"), "image/png");
  await store.remove("abc");
  assert.deepEqual(asked, ["PUT https://acct.r2.cloudflarestorage.com/home/abc", "DELETE https://acct.r2.cloudflarestorage.com/home/abc"]);
});
