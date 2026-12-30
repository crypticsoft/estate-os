import { timingSafeEqual } from "node:crypto";
import { localDev, type AuthFn } from "eve/channels/auth";
import { eveChannel } from "eve/channels/eve";

/**
 * The Estate OS app, which proves itself with a key made fresh each time everything starts. It speaks for
 * the one person on this computer. Give each person their own sign-in before hosting this anywhere.
 */
const estateApp: AuthFn<Request> = (request) => {
  const { APP_KEY, LOCAL_USER } = process.env;
  if (!APP_KEY || !LOCAL_USER) return null;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const key = Buffer.from(`Bearer ${APP_KEY}`);
  if (given.length !== key.length || !timingSafeEqual(given, key)) return null;
  return { attributes: {}, authenticator: "estate-app", principalId: LOCAL_USER, principalType: "user" };
};

// localDev only answers for "npm run agents", on this computer.
export default eveChannel({ auth: [estateApp, localDev()] });
