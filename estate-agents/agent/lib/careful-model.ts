import type { LanguageModelV4Middleware, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { withoutCodeInDraft, withoutCodes, withoutFalseCodeNote } from "./access-codes.ts";
import { withoutSending } from "./cannot.ts";
import { claimsMissingDraft, CORRECTION, correctDraftClaims, type Drafts, mentionsDraft } from "./draft-claims.ts";
import { brokenPromise, correctSavedClaims, promiseCorrection, type Saved, savedCorrection, type Turn, unsavedClaims, withoutBrokenPromises } from "./saved-claims.ts";
import { HELPERS, withoutPromises } from "./waiting-text.ts";

type Part = { type: string; toolName?: string; input?: unknown };

export const streamOf = (parts: readonly LanguageModelV4StreamPart[]) =>
  new ReadableStream<LanguageModelV4StreamPart>({
    start(out) {
      for (const part of parts) out.enqueue(part);
      out.close();
    },
  });

async function readAll(stream: ReadableStream<LanguageModelV4StreamPart>) {
  const parts: LanguageModelV4StreamPart[] = [];
  for await (const part of stream as unknown as AsyncIterable<LanguageModelV4StreamPart>) parts.push(part);
  return parts;
}

/** Cleans a step that uses a tool: no running commentary to the manager, no access codes to a helper. */
export function cleanHandoff<P extends Part>(parts: readonly P[]): P[] {
  if (!parts.some((p) => p.type === "tool-call" && HELPERS.includes(p.toolName ?? ""))) return withoutPromises(parts);
  return withoutPromises(parts)
    // The finished call repeats these pieces, which still hold the original words.
    .filter((p) => !p.type.startsWith("tool-input-"))
    .map((p) => {
      if (p.type !== "tool-call" || !HELPERS.includes(p.toolName ?? "") || typeof p.input !== "string") return p;
      try {
        const input = JSON.parse(p.input) as { message?: unknown };
        return typeof input.message === "string" ? { ...p, input: JSON.stringify({ ...input, message: withoutCodes(p.toolName!, input.message) }) } : p;
      } catch {
        return p; // eve reports the malformed call to the model.
      }
    });
}

export type Records = Saved & { drafts: Drafts };

/**
 * Reads each of the Chief of Staff's steps in full before anyone sees it. If it says something was drafted,
 * logged, booked or opened and the records don't show it, it gets one chance to put that right; after that
 * the false lines are replaced.
 */
export const carefulModel = (readRecords: () => Promise<Records>, turn: Turn & { managerSaid: string }): LanguageModelV4Middleware => ({
  specificationVersion: "v4",
  async wrapGenerate({ doGenerate }) {
    const result = await doGenerate();
    return { ...result, content: cleanHandoff(result.content) };
  },
  async wrapStream({ doStream, model, params }) {
    const { stream, ...rest } = await doStream();
    const parts = cleanHandoff(await readAll(stream));
    const callsTool = (from: readonly LanguageModelV4StreamPart[]) => from.some((p) => p.type === "tool-call");
    const textOf = (from: readonly LanguageModelV4StreamPart[]) => from.map((p) => (p.type === "text-delta" ? p.delta : "")).join("");
    let savedNow = 0;
    const answer = (from: LanguageModelV4StreamPart[], corrected = textOf(from)) => {
      const text = callsTool(from) ? corrected : withoutBrokenPromises(withoutSending(withoutFalseCodeNote(withoutCodeInDraft(corrected), turn.managerSaid)), savedNow);
      return { ...rest, stream: streamOf(text === textOf(from) ? from : withText(from, text)) };
    };
    const text = textOf(parts);
    const nothing: Saved = { now: [], earlier: [] };
    if (callsTool(parts) || (!mentionsDraft(text) && !unsavedClaims(text, nothing, turn.asked).length && !brokenPromise(text, turn))) return answer(parts);
    // If the records can't be read, the receipt under the reply says so.
    const records = await readRecords().catch((error: Error) => void console.warn(`Reply check skipped. ${error.message}`));
    if (!records) return answer(parts);
    savedNow = records.now.length;
    const noDraft = claimsMissingDraft(text, records.drafts);
    const unsaved = unsavedClaims(text, records, turn.asked);
    const promised = brokenPromise(text, turn);
    if (!noDraft && !unsaved.length && !promised) return answer(parts);

    const note = [...(noDraft ? [CORRECTION] : []), ...(unsaved.length ? [savedCorrection(unsaved, records, turn)] : []), ...(promised && !noDraft && !unsaved.length ? [promiseCorrection(promised)] : [])].join("\n");
    const prompt = [...params.prompt, { role: "assistant" as const, content: [{ type: "text" as const, text }] }, { role: "user" as const, content: [{ type: "text" as const, text: note }] }];
    const again = cleanHandoff(await readAll((await model.doStream({ ...params, prompt })).stream));
    if (callsTool(again)) return answer(again);
    const second = textOf(again).trim() ? again : parts;
    const said = textOf(second);
    const honest = claimsMissingDraft(said, records.drafts) ? correctDraftClaims(said, records.drafts) : said;
    return answer(second, correctSavedClaims(honest, records, turn.asked));
  },
});

/** The same step with different words. */
const withText = (parts: LanguageModelV4StreamPart[], text: string): LanguageModelV4StreamPart[] => [
  ...parts.filter((p) => !p.type.startsWith("text-") && p.type !== "finish"),
  { type: "text-start", id: "fixed" }, { type: "text-delta", id: "fixed", delta: text }, { type: "text-end", id: "fixed" },
  ...parts.filter((p) => p.type === "finish"),
];
