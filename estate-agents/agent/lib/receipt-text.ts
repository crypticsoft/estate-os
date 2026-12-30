import { WORKING } from "./waiting-text.ts";

export const RECEIPT_TOOL = "household_receipt";
export const RECEIPT_TITLE = "**Receipt from the household records**";

/** `undefined` means the records couldn't be read, which is different from nothing being saved. */
export function formatReceipt(saved: string[] | undefined) {
  if (!saved) return `${RECEIPT_TITLE}\n- Could not be read. Check the records before relying on this reply.`;
  // One line each, so text from a record can't start a line of its own.
  return `${RECEIPT_TITLE}\n${(saved.length ? saved : ["Nothing was saved or changed."]).map((line) => `- ${line.replace(/\s+/g, " ")}`).join("\n")}`;
}

/**
 * Splits finished replies into the agent's words and the system's receipt. Only model text has a `runId`,
 * so the agent can't pass its own words off as a receipt. eve's `result.reply` holds just the receipt.
 */
export function readReply(events: readonly { type: string; data?: any }[]) {
  const parts = events.filter((e) => e.type === "content.completed" && e.data.phase === "reply" && e.data.kind === "text").map((e) => e.data as { runId?: string; value: string });
  const join = (own: boolean) => parts.filter((part) => Boolean(part.runId) === own && part.value !== WORKING).map((part) => part.value).join("\n\n");
  return { words: join(true), receipt: join(false) };
}

type Message = { role: string; content: unknown };
type Part = { type: string; text?: string; toolName?: string };

/** Removes earlier receipts, and the lookups behind them, from what the model reads. */
export function withoutReceipts<T extends Message>(messages: readonly T[]): T[] {
  const cut = (text: string) => text.split(RECEIPT_TITLE)[0]!.trimEnd();
  return messages.flatMap((message) => {
    if (message.role !== "assistant" && message.role !== "tool") return [message];
    if (typeof message.content === "string") {
      const content = cut(message.content);
      return content ? [{ ...message, content }] : [];
    }
    const content = (message.content as Part[])
      .filter((part) => part.toolName !== RECEIPT_TOOL)
      .map((part) => (part.type === "text" ? { ...part, text: cut(part.text ?? "") } : part))
      .filter((part) => part.type !== "text" || part.text);
    return content.length ? [{ ...message, content }] : [];
  });
}
