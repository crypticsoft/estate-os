// The browser only talks to this app, which passes requests for the Chief of Staff to the agents.
import { defineEventHandler, proxyRequest } from "h3";

import { manager } from "../../../../lib/manager";

export default defineEventHandler((event) => {
  manager(event);
  const { pathname, search } = event.url;
  return proxyRequest(event, `${process.env.EVE_BASE_URL ?? "http://127.0.0.1:2000"}${pathname.slice(pathname.indexOf("/eve/v1/"))}${search}`, {
    headers: { authorization: `Bearer ${process.env.APP_KEY}` },
  });
});
