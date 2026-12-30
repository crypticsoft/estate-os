// Who is using the app, and proof that a request came from the app's own pages.
import { HTTPError, type H3Event } from "h3";

/**
 * On this Mac there is one person, and sign-in is off. With sign-in on, every account would count as the
 * manager, so this refuses until accounts are linked to household members.
 */
export function manager(event: H3Event) {
  const { origin, hostname } = event.url;
  const from = event.req.headers.get("origin");
  // A website can point its own name at this Mac, so only this Mac's names are accepted.
  if (!["127.0.0.1", "localhost"].includes(hostname)) throw new HTTPError({ status: 403, message: "This app only answers on this Mac." });
  // Another website open in the same browser must not be able to approve anything.
  if (event.req.method !== "GET" && from !== origin) throw new HTTPError({ status: 403, message: "This request didn't come from the app." });
  if (process.env.AUTH_DISABLED !== "true" || !process.env.LOCAL_USER) throw new HTTPError({ status: 403, message: "Accounts aren't linked to a household yet." });
  return process.env.LOCAL_USER;
}
