import { expect, test } from "vitest";
import { isStop, localVoice, speakable } from "./hands-free";

test("record ids and formatting aren't read aloud", () => {
  expect(speakable('The visit is **moved**\n\nTicket ID: `026d1d93-08dc-4a2c-9279-1031f04f36db`\n- Boiler at 2 PM')).toBe("The visit is moved. Boiler at 2 PM.");
  expect(speakable("Ticket (026d1d93-08dc-4a2c-9279-1031f04f36db) is open.")).toBe("Ticket  is open.");
  expect(speakable("It moved. The ticket ID is 7cdf204f-5037-4c12-b914-b9e40e26a294.")).toBe("It moved.");
  expect(speakable("Idea: check the filter")).toBe("Idea: check the filter.");
});

test("only a voice stored on this Mac is used", () => {
  const voice = (name: string, localService: boolean, lang = "en-US") => ({ name, localService, lang, default: false }) as SpeechSynthesisVoice;
  expect(localVoice([voice("Online", false), voice("Local", true)], "en-US")?.name).toBe("Local");
  expect(localVoice([voice("Online", false), voice("French", true, "fr-FR")], "en-US")).toBeUndefined();
});

test("a request that only mentions stopping is still sent", () => {
  expect(["Stop listening.", "turn off hands-free", "please stop hands free"].map(isStop)).toEqual([true, true, true]);
  expect(isStop("stop the boiler visit")).toBe(false);
});
