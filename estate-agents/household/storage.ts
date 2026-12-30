// Where attached files are kept: a folder on this Mac, or a private Cloudflare R2 bucket. Off unless a setting turns one on.
import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export type Store = { kind: "local" | "r2"; put(key: string, bytes: Buffer, mime: string): Promise<void>; get(key: string): Promise<Buffer>; remove(key: string): Promise<void> };
export type Storage = { write: Store | null; read: Partial<Record<Store["kind"], Store>> };

export function folderStore(folder: string): Store {
  return {
    kind: "local",
    async put(key, bytes) {
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await writeFile(join(folder, key), bytes, { mode: 0o600 });
    },
    get: (key) => readFile(join(folder, key)),
    remove: (key) => rm(join(folder, key), { force: true }),
  };
}

export type R2 = { accountId: string; bucket: string; accessKeyId: string; secretAccessKey: string };

const hex = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");
const mac = (key: string | Buffer, data: string) => createHmac("sha256", key).update(data).digest();

/** AWS Signature Version 4, which R2 takes. `headers` are signed as given, plus the date and the body's hash. */
export function sign({ method, url, headers, body, accessKeyId, secretAccessKey, region, at }: { method: string; url: URL; headers: Record<string, string>; body: Buffer; accessKeyId: string; secretAccessKey: string; region: string; at: Date }) {
  const amzDate = at.toISOString().replace(/[-:]|\.\d{3}/g, ""), day = amzDate.slice(0, 8);
  const all: Record<string, string> = { ...headers, host: url.host, "x-amz-content-sha256": hex(body), "x-amz-date": amzDate };
  const names = Object.keys(all).sort();
  const signed = names.join(";");
  const request = [method, url.pathname, url.search.slice(1), names.map((n) => `${n}:${all[n]!.trim()}\n`).join(""), signed, all["x-amz-content-sha256"]].join("\n");
  const scope = `${day}/${region}/s3/aws4_request`;
  const key = mac(mac(mac(mac(`AWS4${secretAccessKey}`, day), region), "s3"), "aws4_request");
  const signature = createHmac("sha256", key).update(["AWS4-HMAC-SHA256", amzDate, scope, hex(request)].join("\n")).digest("hex");
  const { host: _, ...sent } = all;
  return { ...sent, authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope},SignedHeaders=${signed},Signature=${signature}` };
}

export function r2Store({ accountId, bucket, accessKeyId, secretAccessKey }: R2, send: typeof fetch = fetch): Store {
  const call = async (method: "PUT" | "GET" | "DELETE", key: string, body: Buffer = Buffer.alloc(0), headers: Record<string, string> = {}) => {
    const url = new URL(`https://${accountId}.r2.cloudflarestorage.com/${bucket}/${key}`);
    const answer = await send(url, { method, headers: sign({ method, url, headers, body, accessKeyId, secretAccessKey, region: "auto", at: new Date() }), ...(method === "PUT" && { body: new Uint8Array(body) }), signal: AbortSignal.timeout(30_000) });
    if (!answer.ok) throw new Error(`The bucket answered ${answer.status} to ${method}.`);
    return answer;
  };
  return {
    kind: "r2",
    put: async (key, bytes, mime) => void (await call("PUT", key, bytes, { "content-type": mime })),
    get: async (key) => Buffer.from(await (await call("GET", key)).arrayBuffer()),
    remove: async (key) => void (await call("DELETE", key)),
  };
}

/**
 * The bucket is only for your own records, or the one named home given as R2_HOME. FILES_ON_THIS_MAC=1 lets
 * every other home keep files in a folder. With neither, nothing can be attached.
 */
export function chooseStorage(env: Record<string, string | undefined>, { folder, home }: { folder: string; home?: string | undefined }): Storage {
  const [accountId, bucket, accessKeyId, secretAccessKey] = ["R2_ACCOUNT_ID", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"].map((n) => env[n]?.trim());
  const usesBucket = home === undefined || home === env.R2_HOME?.trim();
  const r2 = usesBucket && accountId && bucket && accessKeyId && secretAccessKey ? r2Store({ accountId, bucket, accessKeyId, secretAccessKey }) : undefined;
  // Files saved here earlier stay readable after the bucket is set up.
  const local = folderStore(join("data/files", folder.split("/").pop()!));
  const write = r2 ?? (env.FILES_ON_THIS_MAC === "1" ? local : null);
  return { write, read: { local, ...(r2 && { r2 }) } };
}
