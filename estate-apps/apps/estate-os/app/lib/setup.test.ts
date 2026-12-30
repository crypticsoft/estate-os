import { expect, test } from "vitest";

import { groupProgress } from "./setup";

const q = (key: string, state: "open" | "answered" | "none" | "skipped", count = state === "answered" ? 1 : 0) => ({ key, state, count });

test("a group says what it has and what is still to check", () => {
  expect(groupProgress({ key: "people", name: "People you call", questions: [q("trades", "answered", 3), q("outdoors", "none"), q("others", "none")] })).toEqual({ summary: "3 companies", state: "done", button: "Open" });
  expect(groupProgress({ key: "vehicles", name: "Vehicles", questions: [q("vehicles", "answered", 2), q("oil", "answered"), q("registration", "open")] })).toEqual({ summary: "2 vehicles added · registration to check", state: "part", button: "Continue" });
  expect(groupProgress({ key: "appliances", name: "Appliances", questions: [q("appliances", "open"), q("repairs", "open")] })).toEqual({ summary: "", state: "new", button: "Start" });
});
