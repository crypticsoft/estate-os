// Turns speech into text with the browser's Web Speech API. It runs on this device when the browser has the
// speech files. Otherwise the browser uses its own online service (Google's, in Chrome), and only after the person chooses that.
import { useEffect, useRef, useState } from "react";

type Heard = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean; processLocally: boolean;
  start(): void; stop(): void; abort(): void;
  onresult: ((event: Heard) => void) | null; onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null;
};
type Options = { langs: string[]; processLocally: true };
type OnlineRecognizer = { new (): Recognition };
type Recognizer = { new (): Recognition; available(options: Options): Promise<string>; install(options: Options): Promise<boolean> };

/** Undefined when this browser can't promise to keep the audio on this device. */
export function onDevice(): Recognizer | undefined {
  const found = (globalThis as { SpeechRecognition?: Recognizer }).SpeechRecognition;
  return found && "available" in found && "install" in found && "processLocally" in found.prototype ? found : undefined;
}

/** The Web Speech API as most browsers have it, which can send the audio to the browser's maker. */
export function anySpeech(): OnlineRecognizer | undefined {
  const found = globalThis as { SpeechRecognition?: OnlineRecognizer; webkitSpeechRecognition?: OnlineRecognizer };
  return found.SpeechRecognition ?? found.webkitSpeechRecognition;
}

const CHOICE = "estate.speech.online";
const choseOnline = () => {
  try {
    return localStorage.getItem(CHOICE) === "yes";
  } catch {
    return false;
  }
};

export const joinHeard = (before: string, { results }: Heard) =>
  [before, ...Array.from(results, (r) => r[0]?.transcript ?? "")].map((part) => part.trim()).filter(Boolean).join(" ");

const PROBLEMS: Record<string, string> = {
  "not-allowed": "The browser isn't allowed to use the microphone. Allow it for this page, then try again.",
  "audio-capture": "No microphone was found.",
  network: "The browser's speech service can't be reached. You can still type.",
  "no-speech": "Nothing was heard. Try again.",
};
const FAILED = "Dictation stopped working. You can still type.";

type Also = { onHeard(): void; onEnd(text: string, error?: string): void };
export type Dictation = { state: "hidden" | "ready" | "needs-setup" | "downloading" | "listening"; online: boolean; canDownload: boolean; problem: string; start(before: string, also?: Also): void; stop(): void; cancel(): void; download(): void; useOnline(): void };

/** `onText` gets the whole message so far: what was already typed, then what was heard. */
export function useDictation(onText: (text: string) => void): Dictation {
  const [state, setState] = useState<Dictation["state"]>("hidden");
  const [problem, setProblem] = useState("");
  const [canDownload, setCanDownload] = useState(false);
  const [online, setOnline] = useState(false);
  const current = useRef<Recognition>(undefined);
  const options = (): Options => ({ langs: [navigator.language || "en-US"], processLocally: true });

  useEffect(() => {
    let here = true;
    const local = onDevice()?.available(options()).catch(() => "unavailable") ?? Promise.resolve("unavailable");
    void local.then((is) => {
      if (!here || !anySpeech()) return;
      const ready = is === "available";
      setCanDownload(!ready && is !== "unavailable");
      setOnline(!ready && choseOnline());
      setState(ready || choseOnline() ? "ready" : "needs-setup");
    });
    return () => {
      here = false;
      cancel();
    };
  }, []);

  function cancel() {
    const recognition = current.current;
    if (!recognition) return;
    current.current = undefined;
    recognition.onresult = recognition.onerror = recognition.onend = null;
    recognition.abort();
    setState("ready");
  }

  function start(before: string, also?: Also) {
    const Recognizer = online ? anySpeech() : onDevice();
    if (!Recognizer || current.current) return;
    setProblem("");
    const recognition = new Recognizer();
    Object.assign(recognition, { lang: options().langs[0], continuous: true, interimResults: true, processLocally: !online });
    let next: Dictation["state"] = "ready";
    let text = "";
    let failed: string | undefined;
    recognition.onresult = (event) => {
      text = joinHeard(before, event);
      onText(text);
      also?.onHeard();
    };
    recognition.onerror = ({ error }) => {
      failed = error;
      if (!online && (error === "service-not-allowed" || error === "language-not-supported")) next = "needs-setup";
      else if (error !== "aborted" && !(also && error === "no-speech")) setProblem(PROBLEMS[error] ?? FAILED);
    };
    recognition.onend = () => {
      current.current = undefined;
      setState(next);
      also?.onEnd(text, failed);
    };
    try {
      recognition.start();
      current.current = recognition;
      setState("listening");
    } catch {
      setProblem(FAILED);
      also?.onEnd("", "failed");
    }
  }

  function download() {
    setProblem("");
    setState("downloading");
    // Some browsers never answer, so stop waiting after five minutes.
    const late = new Promise<boolean>((done) => setTimeout(() => done(false), 300_000));
    void Promise.race([onDevice()!.install(options()), late]).catch(() => false).then((ok) => {
      setState(ok ? "ready" : "needs-setup");
      if (ok) setOnline(false);
      if (!ok) setProblem("The browser couldn't download its speech files. You can still type.");
    });
  }

  function useOnline() {
    try {
      localStorage.setItem(CHOICE, "yes");
    } catch {
      // It will ask again next time.
    }
    setProblem("");
    setOnline(true);
    setState("ready");
  }

  return { state, online, canDownload, problem, start, stop: () => current.current?.stop(), cancel, download, useOnline };
}
