import { defineHarness } from "eve/experimental/harness";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { fetchReceipt, turnOf } from "./household.ts";
import { formatReceipt, RECEIPT_TOOL, withoutReceipts } from "./receipt-text.ts";

/**
 * Ends every reply with what was really saved. The household service writes it; the model never sees it.
 *
 * eve drops text added after the model has already answered, but shows text that follows a tool call. So when
 * the model finishes, the harness itself looks up the receipt, then ends the reply with it.
 */
export const receiptHarness = defineHarness({
  tools: {
    [RECEIPT_TOOL]: defineTool({
      description: "Reads back what was saved for this reply. Only the system uses this.",
      inputSchema: z.strictObject({}),
      execute: (_input, ctx) => fetchReceipt(ctx.session.auth.current?.principalId, turnOf(ctx.session)),
    }),
  },
  async next(ctx, below) {
    const receipt = ctx.reason === "call" ? ctx.calls.filter((call) => call.tag === RECEIPT_TOOL).at(-1) : undefined;
    if (receipt) return { settle: { text: formatReceipt(receipt.status === "completed" ? (receipt.output as string[]) : undefined) } };
    const action = await below();
    return action.settle === undefined ? action : { call: [{ tool: RECEIPT_TOOL, input: {}, tag: RECEIPT_TOOL }] };
  },
  // The model sees neither the lookup nor old receipts, so it can't learn to write its own.
  async request(_ctx, below) {
    const request = await below();
    const { [RECEIPT_TOOL]: _hidden, ...tools } = request.tools;
    return { ...request, tools, messages: withoutReceipts(request.messages) };
  },
});
