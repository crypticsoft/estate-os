export const WORKING = "Working on it…";
export const WAIT_TOOL = "eve__task_wait";

type Message = { role: string; kind?: string; content: unknown };
type Tasks = { working: readonly unknown[] } | undefined;

const isManager = (m: Message) => m.role === "user" && (m.kind ?? "user") === "user";

/** Everything since the manager last spoke. eve tags its own notes and task results with other kinds. */
const sinceManager = (messages: readonly Message[]) => messages.slice(messages.map(isManager).lastIndexOf(true) + 1);

const textOf = (content: unknown) => (typeof content === "string" ? content : Array.isArray(content) ? content.map((p) => (p?.type === "text" ? p.text : "")).join(" ") : "");

/** What the manager just asked, everything they have said, and the helpers called since. */
export const readTurn = (messages: readonly Message[]) => ({
  asked: textOf(messages.filter(isManager).at(-1)?.content),
  managerSaid: messages.filter(isManager).map((m) => textOf(m.content)).join("\n"),
  helpers: sinceManager(messages).flatMap((m) => (m.role === "assistant" && Array.isArray(m.content) ? m.content.filter((p) => p?.type === "tool-call" && HELPERS.includes(p.toolName)).map((p) => p.toolName as string) : [])),
});

/** A helper is still working and the manager hasn't just said something new, so there is nothing true to say yet. */
export const mustWait = (messages: readonly Message[], tasks: Tasks, tools: object) =>
  Boolean(tasks?.working.length) && WAIT_TOOL in tools && sinceManager(messages).some((m) => m.role !== "user" || m.kind === "task.result");

/** Helpers are started by these tools; what the model says while starting one is a promise, not a result. */
export const HELPERS = ["assets", "communications", "scheduling", "tickets"];

type Part = { type: string; toolName?: string };

/** Drops the text of a step that uses a tool, such as "I'll draft a message": nothing has happened yet. Answers keep theirs. */
export const withoutPromises = <P extends Part>(parts: readonly P[]): P[] =>
  parts.some((p) => p.type === "tool-call") ? parts.filter((p) => p.type !== "text" && !p.type.startsWith("text-")) : [...parts];

export const alreadySaid = (messages: readonly Message[]) => sinceManager(messages).some((m) => m.role === "assistant" && JSON.stringify(m.content).includes(WORKING));
