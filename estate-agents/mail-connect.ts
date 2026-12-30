// Connects the household's Gmail: npm run mail:connect. You sign in with Google in your own browser.
// Add "-- --disconnect" to sign out and delete the saved sign-in.
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { forgetSignIn, readClient, readSignIn, saveSignIn, SCOPES, TOKEN_URL } from "./household/gmail.ts";

const file = process.env.GMAIL_CLIENT_FILE?.trim();
try {
  if (!file) throw new Error('GMAIL_CLIENT_FILE is not set in .env.local. See "Gmail" in the README.');
  if (process.argv.includes("--disconnect")) {
    const old = readSignIn(file);
    if (old) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token: old.refresh }) }).catch(() => undefined);
    forgetSignIn(file);
    console.log(old ? `Disconnected ${old.address}. Restart Estate OS.` : "No mailbox was connected.");
  } else {
    const client = readClient(file);
    const secret = randomBytes(32).toString("base64url"), state = randomBytes(16).toString("base64url");
    let done!: (code: string) => void, failed!: (error: Error) => void;
    const answer = new Promise<string>((ok, no) => { done = ok; failed = no; });
    // Google sends the answer back to this Mac only, on a port nothing else can guess.
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname !== "/" || url.searchParams.get("state") !== state) return res.writeHead(404).end();
      const code = url.searchParams.get("code");
      res.writeHead(200, { "content-type": "text/plain" }).end(code ? "Done. You can close this page and go back to the terminal." : "Nothing was connected. You can close this page.");
      code ? done(code) : failed(new Error("Google didn't allow the connection. Nothing was saved."));
    });
    await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
    const redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const page = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: client.id, redirect_uri: redirect, response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent select_account", state, code_challenge: createHash("sha256").update(secret).digest("base64url"), code_challenge_method: "S256" })}`;
    console.log(`Sign in with the household's test mailbox, not a personal one. If no page opens, open this:\n\n${page}\n`);
    if (process.platform === "darwin") spawn("open", [page], { stdio: "ignore" }).on("error", () => undefined);
    const giveUp = setTimeout(() => failed(new Error("Nobody signed in within ten minutes. Nothing was saved.")), 600_000);
    const code = await answer.finally(() => { clearTimeout(giveUp); server.close(); });
    const response = await fetch(TOKEN_URL, { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: client.id, client_secret: client.secret, redirect_uri: redirect, code_verifier: secret }) });
    const token = (await response.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; scope?: string };
    if (!response.ok || !token.access_token || !token.refresh_token) throw new Error(`Google refused the sign-in (${response.status}). Nothing was saved.`);
    if (!SCOPES.every((s) => token.scope?.split(" ").includes(s))) throw new Error("Both boxes, reading and sending, have to be ticked. Nothing was saved. Please try again.");
    const profile = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: { authorization: `Bearer ${token.access_token}` } });
    if (!profile.ok) throw new Error(`Gmail didn't answer (${profile.status}). Is the Gmail API turned on in the Google Cloud project? Nothing was saved.`);
    const { emailAddress } = (await profile.json()) as { emailAddress: string };
    saveSignIn(file, { address: emailAddress, refresh: token.refresh_token });
    console.log(`Connected ${emailAddress}. Restart Estate OS to start using it.\nWrong mailbox? Run: npm run mail:connect -- --disconnect`);
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
