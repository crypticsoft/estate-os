import { expect, test } from "vitest";

import { ages, readAnswer } from "./heard";

test("a bare number is read as the age", () => {
  expect(readAnswer("bosch three", { make: "Bosch", years: null })).toEqual({ have: true, make: "Bosch", years: "3", note: "" });
  expect([ages("about twenty five years"), ages("a couple of years"), ages("the old one")]).toEqual([[25], [2], []]);
});

test("a guess is left out and nothing said is lost", () => {
  expect(readAnswer("it's fairly new", { make: "Samsung", years: 1 })).toEqual({ have: true, make: "", years: "", note: "it's fairly new" });
  expect(readAnswer("LG, 4 years, the drum was replaced 2 years ago", { make: "LG", years: 4 })).toMatchObject({ make: "LG", years: "4" });
});

test("not having one is heard", () => {
  expect(readAnswer("No, we don't have one").have).toBe(false);
  expect(readAnswer("no idea, maybe five", {}).years).toBe("5");
});

test("a common brand is caught without the model", () => {
  expect(readAnswer("samsung six")).toMatchObject({ make: "Samsung", years: "6" });
});
