import { defineTool } from "eve/tools";
import type { Records } from "./careful-model.ts";
import { actions, type ActionName, type Helper } from "../../household/actions.ts";

type Call = { helper: Helper; name: ActionName; user?: string; input: unknown; signal: AbortSignal; turn?: string };
type Session = { id: string; turn: { id: string }; parent?: { rootSessionId: string; turn: { id: string } } };

/** The manager's message that this work belongs to. A helper uses the Chief of Staff's, so one receipt covers everyone. */
export const turnOf = (session: Session) => (session.parent ? `${session.parent.rootSessionId}:${session.parent.turn.id}` : `${session.id}:${session.turn.id}`);

const url = (path: string) => `${process.env.HOUSEHOLD_URL ?? "http://127.0.0.1:4310"}/${path}`;

async function read<T>(path: string, user: string | undefined, turn: string) {
  const response = await fetch(url(path), { method: "POST", signal: AbortSignal.timeout(5_000), headers: { authorization: `Bearer ${process.env.AGENT_KEY}`, "x-user": user ?? "", "x-turn": turn } });
  if (!response.ok) throw new Error(`The household records could not be read (${path}: ${response.status} ${(await response.text()).slice(0, 200)}).`);
  return ((await response.json()) as { result: T }).result;
}

export const fetchToday = (user: string | undefined) => read<string>("today", user, "");
export const fetchReceipt = (user: string | undefined, turn: string) => read<string[]>("receipt", user, turn);
export const fetchSaved = (user: string | undefined, turn: string) => read<Records>("saved", user, turn);

async function ask(kind: "agent" | "describe", { helper, name, user, input, signal, turn }: Call) {
  if (!user) throw new Error("Nobody is signed in.");
  const response = await fetch(url(`${kind}/${name}`), {
    method: "POST",
    signal,
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.AGENT_KEY}`, "x-helper": helper, "x-user": user, ...(turn && { "x-turn": turn }) },
    body: JSON.stringify(input),
  });
  const answer = (await response.json()) as { today?: string; result?: unknown; error?: string };
  if (!response.ok) throw new Error(answer.error ?? "The household service had a problem.");
  return answer;
}

/** Builds one helper's tool from the shared action list. The household service checks the same limits again. */
export function householdTool(helper: Helper, name: ActionName) {
  const action: { description: string; input: (typeof actions)[ActionName]["input"]; helpers: Helper[]; asks?: string } = actions[name];
  if (!action.helpers.includes(helper)) throw new Error(`${helper} is not allowed to use ${name}`);
  const questions = new Map<string, string>();
  return defineTool({
    description: action.asks ? `${action.description} A person is asked to approve this first.` : action.description,
    inputSchema: action.input,
    ...(action.asks && {
      approval: {
        // The question comes from the household's records, so a person never approves the agent's own description.
        async request({ callId, toolInput, session, abortSignal }) {
          try {
            const { result } = await ask("describe", { helper, name, user: session.auth.current?.principalId, input: toolInput, signal: abortSignal });
            questions.set(callId, String(result));
            return "user-approval";
          } catch (error) {
            return { type: "denied", reason: (error as Error).message };
          }
        },
        prompt({ callId }) {
          const question = questions.get(callId) ?? `${action.description} ${action.asks} Check the details below.`;
          questions.delete(callId);
          return question;
        },
      },
    }),
    async execute(input, ctx) {
      const { today, result } = await ask("agent", { helper, name, user: ctx.session.auth.current?.principalId, input, signal: ctx.abortSignal, turn: turnOf(ctx.session) });
      return { today, result: result ?? null };
    },
  });
}
