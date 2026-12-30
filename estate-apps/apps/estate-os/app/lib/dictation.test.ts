import { afterEach, expect, test, vi } from "vitest";
import { anySpeech, joinHeard, onDevice } from "./dictation";

afterEach(() => vi.unstubAllGlobals());

test("what was typed stays in front of what is heard", () => {
  const heard = { results: [[{ transcript: "move the boiler visit" }], [{ transcript: " to Friday" }]] };
  expect(joinHeard("Please ", heard)).toBe("Please move the boiler visit to Friday");
  expect(joinHeard("", heard)).toBe("move the boiler visit to Friday");
});

test("a browser that can only recognize speech online never counts as on-device", () => {
  expect(onDevice()).toBeUndefined();
  vi.stubGlobal("SpeechRecognition", class {});
  expect(onDevice()).toBeUndefined();
  expect(anySpeech()).toBeDefined();
  vi.stubGlobal("SpeechRecognition", class { static available() {} static install() {} get processLocally() { return true; } });
  expect(onDevice()).toBeDefined();
});
