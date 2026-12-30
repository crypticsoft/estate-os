import { defineDynamic, defineInstructions } from "eve/instructions";
import { fetchToday } from "./household.ts";
import { todayText } from "./today-text.ts";

/** Tells an agent the date at the household. A helper that had to guess looked for visits in 2024. */
export const today = () =>
  defineDynamic(async (ctx) => {
    try {
      const day = await ctx.memo(["today", ctx.turn?.id ?? null], () => fetchToday(ctx.session.auth.current?.principalId));
      return defineInstructions({ content: todayText(day) });
    } catch (error) {
      console.warn(`Today's date could not be read. ${(error as Error).message}`);
      return null;
    }
  });
