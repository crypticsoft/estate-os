import { expect, test } from "vitest";

import { date, said } from "./when";

test("a half-remembered date never shows the day it is filed under", () => {
  expect(date("2026-11-15", "month")).toBe("Nov 2026");
  expect(date("2022-07-01", "year")).toBe("2022");
  expect(date("2022-07-01", "about")).toBe("about 2022");
  expect(date("2026-11-26")).toBe("Nov 26, 2026");
});

test("a saved date goes back to the records the way it was said", () => {
  expect([said("2027-05-01", "month"), said("2022-07-01", "year"), said("2022-07-01", "about"), said("2026-11-26", null), said(null)]).toEqual(["2027-05", "2022", "~2022", "2026-11-26", ""]);
});
