// The Today, Calendar, Inbox and Binder pages read and decide through here. The key that can approve things stays on the server.
import { defineEventHandler, getRouterParam, readBody } from "h3";

import { manager } from "../../../lib/manager";

const ALLOWED = ["view_calendar", "view_inbox", "view_receipt", "view_bookable", "check_visit", "save_visit", "cancel_visit", "decide_message", "triage_message", "redraft_message", "save_vendor_email", "stop_reply", "view_today", "view_setup", "answer_setup", "open_ticket", "save_service", "remove_service", "mark_service_done", "view_files", "open_file", "add_file", "remove_file", "view_binders", "view_binder", "view_category", "save_vendor", "save_record", "move_record", "save_home_plan", "remove_home_plan", "add_mileage", "log_work", "save_warranty", "save_routine", "remove_from_binder", "remove_item"];

export default defineEventHandler(async (event) => {
  const user = manager(event);
  const name = getRouterParam(event, "name") ?? "";
  const reply = (status: number, value: unknown) => Response.json(value, { status, headers: { "cache-control": "no-store" } });
  if (!ALLOWED.includes(name)) return reply(404, { error: "Unknown request." });
  const answer = await fetch(`${process.env.HOUSEHOLD_URL ?? "http://127.0.0.1:4310"}/person/${name}`, {
    method: "POST",
    signal: AbortSignal.timeout(name === "decide_message" || name.endsWith("_file") ? 40_000 : 20_000),
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.PERSON_KEY}`, "x-user": user },
    body: JSON.stringify((await readBody(event)) ?? {}),
  }).catch(() => undefined);
  if (!answer) return reply(502, { error: "The household records aren't running, so they can't be reached right now." });
  return reply(answer.status, await answer.json());
});
