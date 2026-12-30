import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createMaxStepsHarness } from "eve/experimental/harness";
import { anthropic } from "eve/models/anthropic";

// `npm run setup` makes "estate-local": the same Ollama model with room for longer conversations.
// Claude when an API key is set, otherwise a free model on this computer.
const local = createOpenAICompatible({ name: "ollama", baseURL: `${process.env.OLLAMA_URL ?? "http://127.0.0.1:11434"}/v1`, includeUsage: true });

// A confused model can retry the same mistake forever. After 12 steps it must answer with what it has.
export const stepLimit = createMaxStepsHarness(12, { onExceed: "wrapUp" });
const experimental = { harness: stepLimit };

const useClaude = process.env.AGENT_MODEL ? process.env.AGENT_MODEL === "claude" : Boolean(process.env.ANTHROPIC_API_KEY);

export const settings = useClaude
  ? { model: anthropic(process.env.CLAUDE_MODEL ?? "claude-sonnet-5-6"), experimental }
  : { model: local(process.env.LOCAL_MODEL ?? "estate-local"), modelContextWindowTokens: 32_768, reasoning: "none" as const, experimental };
