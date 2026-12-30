// A spoken conversation: listen, send at a pause, read the reply aloud, listen again.
// Listening is in dictation.ts. Replies are read only by voices stored on this device. The microphone is off while a reply is read, so it never hears itself.
import { useEffect, useRef, useState } from "react";

import type { Dictation } from "./dictation";

const PAUSE = 1800; // Long enough to think in the middle of a sentence.
const QUIET = 120_000; // An open microphone nobody is using turns itself off.
const SETTLE = 800;

export const isStop = (text: string) => /^(please )?(stop listening|stop hands[- ]free|turn off hands[- ]free)\W*$/i.test(text.trim());

/** Leaves out what makes no sense aloud, such as record ids and formatting. */
export const speakable = (text: string) =>
  text.split("\n").filter((line) => !/^\W*(\w+ )?id\W/i.test(line))
    .map((line) => line.replace(/(^|[.!?]\s+)(the |its )?(\w+ )?id is `?[0-9a-f]{8}-[0-9a-f-]{27}`?\.?/gi, "$1").replace(/\(?`?\b[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b`?\)?/gi, "").replace(/^\s*([-*•#]+)\s+/, "").replace(/[*`_#]/g, "").trim())
    .filter(Boolean).map((line) => (/[.!?:,;]$/.test(line) ? line : `${line}.`)).join(" ");

export function localVoice(voices: SpeechSynthesisVoice[], language: string) {
  const usable = voices.filter((v) => v.localService && v.lang.slice(0, 2) === language.slice(0, 2));
  return usable.find((v) => v.default) ?? usable.find((v) => v.lang.replace("_", "-") === language) ?? usable[0];
}

async function findVoice() {
  if (!("speechSynthesis" in window)) return undefined;
  if (!speechSynthesis.getVoices().length)
    await new Promise((done) => {
      speechSynthesis.addEventListener("voiceschanged", done, { once: true });
      setTimeout(done, 1500);
    });
  return localVoice(speechSynthesis.getVoices(), navigator.language || "en-US");
}

type Phase = "off" | "listening" | "working" | "speaking" | "approval";
type Options = {
  voice: Dictation;
  /** The agent has finished, or is waiting for a yes or no. */
  settled: boolean;
  approving: boolean;
  /** What hasn't been read aloud yet. Reading it marks it as read. */
  unread: () => string;
  send: (text: string) => void;
  setText: (text: string) => void;
};

export function useHandsFree(options: Options) {
  const [phase, setPhase] = useState<Phase>("off");
  const [note, setNote] = useState("");
  const latest = useRef(options);
  latest.current = options;
  const on = useRef(false);
  const heardAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Kept here because Chrome can drop an utterance nothing refers to, and then never says it finished.
  const speech = useRef<{ utterance: SpeechSynthesisUtterance; done: () => void }>(undefined);
  const voiceUsed = useRef<SpeechSynthesisVoice>(undefined);

  function off(why = "") {
    if (!on.current) return;
    on.current = false;
    clearTimeout(timer.current);
    speech.current = undefined;
    speechSynthesis.cancel();
    latest.current.voice.cancel();
    setPhase("off");
    setNote(why);
  }

  function listen() {
    if (!on.current) return;
    setPhase("listening");
    latest.current.voice.start("", {
      onHeard: () => {
        heardAt.current = Date.now();
        clearTimeout(timer.current);
        timer.current = setTimeout(() => latest.current.voice.stop(), PAUSE);
      },
      onEnd: (text, error) => {
        clearTimeout(timer.current);
        if (!on.current) return;
        if (error && error !== "no-speech") return off();
        if (isStop(text)) {
          latest.current.setText("");
          return off("Hands-free is off.");
        }
        if (text.trim()) {
          setPhase("working");
          return latest.current.send(text.trim());
        }
        if (Date.now() - heardAt.current > QUIET) return off("Hands-free turned off because nobody was talking.");
        timer.current = setTimeout(listen, 300);
      },
    });
  }

  const next = () => {
    if (!on.current) return;
    heardAt.current = Date.now();
    if (latest.current.approving) setPhase("approval");
    else timer.current = setTimeout(listen, 300);
  };

  function say(text: string) {
    setPhase("speaking");
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voiceUsed.current!;
    utterance.lang = voiceUsed.current!.lang;
    const done = () => {
      if (speech.current?.utterance !== utterance) return;
      speech.current = undefined;
      clearTimeout(timer.current);
      next();
    };
    speech.current = { utterance, done };
    // If the voice never starts, carry on. The words are on the screen.
    timer.current = setTimeout(() => { speechSynthesis.cancel(); done(); }, 6000);
    utterance.onstart = () => clearTimeout(timer.current);
    utterance.onend = utterance.onerror = done;
    speechSynthesis.speak(utterance);
  }

  const { settled, approving } = options;
  useEffect(() => {
    if (!settled || (phase !== "working" && phase !== "approval")) return;
    // The reply and its receipt arrive separately, so wait until both are in.
    const wait = setTimeout(() => {
      const text = latest.current.unread();
      if (text) say(text);
      else next();
    }, SETTLE);
    return () => clearTimeout(wait);
  }, [phase, settled, approving]);

  useEffect(() => {
    const hidden = () => document.hidden && off("Hands-free turned off because the page was hidden.");
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      off();
    };
  }, []);

  async function start() {
    setNote("");
    voiceUsed.current = await findVoice();
    if (!voiceUsed.current) return setNote("This browser has no voice stored on this Mac, so hands-free can't read replies aloud.");
    on.current = true;
    heardAt.current = Date.now();
    // Reads a request that is already waiting, and otherwise starts listening.
    setPhase("working");
  }

  return {
    phase, note, start, off,
    /** Sent with the button or the Enter key while hands-free is on. */
    sent: () => on.current && (clearTimeout(timer.current), setPhase("working")),
    skip: () => {
      const { done } = speech.current ?? {};
      if (!done) return;
      done();
      speechSynthesis.cancel();
    },
  };
}
