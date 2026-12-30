// Creates .env.local with random keys for this computer. Leaves an existing file alone.
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

const key = () => randomBytes(32).toString("hex");
if (existsSync(".env.local")) console.log(".env.local already exists");
else {
  writeFileSync(".env.local", `AGENT_KEY=${key()}\nPERSON_KEY=${key()}\nINTAKE_KEY=${key()}\nLOCAL_USER=local-dev\nEVE_TELEMETRY_DISABLED=1\n# Optional: use Claude instead of the local model\n# ANTHROPIC_API_KEY=\n`, { mode: 0o600 });
  console.log("Created .env.local");
}

// Ollama's default memory is too short for an agent's instructions, and its API can't raise it per call.
// This adds a named copy of the settings; the model file itself is shared, not duplicated.
const response = await fetch(`${process.env.OLLAMA_URL ?? "http://127.0.0.1:11434"}/api/create`, {
  method: "POST",
  body: JSON.stringify({ model: "estate-local", from: process.env.BASE_MODEL ?? "qwen3.5:latest", parameters: { num_ctx: 32_768, temperature: 0.2 }, stream: false }),
});
console.log(response.ok ? "Local model ready: estate-local" : `Ollama said: ${await response.text()}`);
