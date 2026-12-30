import type { LanguageModelV4, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { wrapLanguageModel } from "ai";
import { defineHarness } from "eve/experimental/harness";
import { carefulModel, streamOf } from "./careful-model.ts";
import { fetchSaved } from "./household.ts";
import { settings } from "./model.ts";
import { alreadySaid, mustWait, readTurn, WAIT_TOOL, WORKING } from "./waiting-text.ts";

const users = new Map<string, string | undefined>();
const none = { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 };
const finish = { finishReason: { unified: "tool-calls", raw: undefined }, usage: { inputTokens: none, outputTokens: { total: 0, text: 0, reasoning: 0 } } } as const;

/** Stands in for the model for one step: says "Working on it…" at most once, then waits. */
function waiter(say: boolean): LanguageModelV4 {
  const call = () => ({ type: "tool-call", toolCallId: `wait_${crypto.randomUUID()}`, toolName: WAIT_TOOL, input: "{}" }) as const;
  return {
    specificationVersion: "v4",
    provider: "estate",
    modelId: "waiting",
    supportedUrls: {},
    doGenerate: async () => ({ content: [...(say ? [{ type: "text", text: WORKING } as const] : []), call()], ...finish, warnings: [] }),
    async doStream() {
      const parts: LanguageModelV4StreamPart[] = [{ type: "stream-start", warnings: [] }];
      if (say) parts.push({ type: "text-start", id: "0" }, { type: "text-delta", id: "0", delta: WORKING }, { type: "text-end", id: "0" });
      parts.push(call(), { type: "finish", ...finish });
      return { stream: streamOf(parts) };
    },
  };
}

/**
 * Keeps the Chief of Staff quiet until its helpers report back. Asked to speak while a helper was still
 * working, the model said things like "I've asked the vendor" before anything had happened.
 */
export const waitingHarness = defineHarness({
  // Runs just before `call`, which isn't told who is signed in.
  model(ctx, below) {
    users.set(ctx.session.id, ctx.session.auth.current?.principalId);
    return below();
  },
  call(ctx, below) {
    const { messages, tools } = ctx.request;
    if (ctx.purpose !== "turn") return below();
    if (mustWait(messages, ctx.tasks, tools)) return below({ model: waiter(!alreadySaid(messages)) });
    const user = users.get(ctx.sessionId);
    return below({ model: wrapLanguageModel({ model: settings.model, middleware: carefulModel(() => fetchSaved(user, `${ctx.sessionId}:${ctx.turnId}`), readTurn(messages)) }) });
  },
});
