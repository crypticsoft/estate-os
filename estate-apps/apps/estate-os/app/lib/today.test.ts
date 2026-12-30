import { expect, test } from "vitest";

import { showTime } from "./dates";
import type { TodayView } from "./household";
import { summary, tiles } from "./today";

const quiet = { home: "H", now: "2026-12-27 08:00", today: "2026-12-27", waiting: { drafts: 0, unsure: 0, emails: 0 }, visits: [], jobs: { total: 0, overdue: 0, list: [] }, mail: { connected: false, problem: null, latest: [] }, care: [], ending: [], services: [], canEdit: true } as TodayView;
const visit = (date: string) => ({ id: date, title: "x", vendor: null, asset: null, done: false, over: false, pieces: [{ date, from: 540, to: 600 }] });

test("the check-in counts only what needs a look", () => {
  expect(summary(quiet)).toBe("No visits today. Nothing is overdue. Nothing is waiting for you.");
  const busy = { ...quiet, visits: [visit("2026-12-27"), visit("2026-12-28")], jobs: { total: 9, overdue: 6, list: [] }, waiting: { drafts: 1, unsure: 1, emails: 2 }, care: [{ status: "overdue" }, { status: "soon" }] } as unknown as TodayView;
  expect(summary(busy)).toBe("1 visit today. Overdue: 6 jobs and 1 care routine. Waiting for you: 1 draft, 2 vendor emails and 1 email that may not have been sent.");
});

test("times read as the household's clock", () => expect(showTime("2026-12-27 14:05")).toBe("Dec 27, 2:05 PM"));

test("the tiles never guess at jobs they weren't given", () => {
  const job = (priority: string) => ({ id: priority, title: priority, dueOn: "2026-12-20", priority });
  const late = (overdue: number) => tiles({ ...quiet, jobs: { total: overdue, overdue, list: [job("urgent"), job("high")] } })[1]!.detail;
  expect(late(2)).toBe("1 urgent · 1 high");
  expect(late(9)).toBe("Past their due date");
  expect(tiles(quiet).map((t) => t.value)).toEqual([0, 0, 0, 0]);
});
