import { expect, test } from "vitest";
import { addDays, clock, weekOf } from "./dates";
import { sideBySide } from "./overlap";

test("visits that overlap share the width, and others keep all of it", () => {
  const at = sideBySide([{ id: "a", from: 540, to: 660 }, { id: "b", from: 600, to: 720 }, { id: "c", from: 660, to: 700 }, { id: "d", from: 780, to: 840 }]);
  expect(at.get("a")).toEqual({ left: 0, width: 50 });
  expect(at.get("b")).toEqual({ left: 50, width: 50 });
  expect(at.get("c")).toEqual({ left: 0, width: 50 });
  expect(at.get("d")).toEqual({ left: 0, width: 100 });
});

test("back-to-back visits don't overlap", () => {
  const at = sideBySide([{ id: "a", from: 540, to: 600 }, { id: "b", from: 600, to: 660 }]);
  expect([at.get("a")!.width, at.get("b")!.width]).toEqual([100, 100]);
});

test("weeks start on Sunday and cross into a new year", () => {
  expect(weekOf("2026-12-30")).toEqual(["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  expect(addDays("2027-03-14", 1)).toBe("2027-03-15");
});

test("times read like a clock", () => {
  expect([0, 720, 785, 1440].map(clock)).toEqual(["12 AM", "12 PM", "1:05 PM", "12 AM"]);
});
