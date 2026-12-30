import { expect, test } from "vitest";
import { withConversation } from "./conversations";

const day = 86_400_000;

test("a conversation keeps its first title and moves to the top when used again", () => {
  let list = withConversation([], { id: "a", title: "  When was the\nboiler serviced? ", at: day });
  list = withConversation(list, { id: "b", title: "Book the gutters", at: 2 * day });
  list = withConversation(list, { id: "a", title: "And the cost?", at: 3 * day });
  expect(list).toEqual([{ id: "a", title: "When was the boiler serviced?", at: 3 * day }, { id: "b", title: "Book the gutters", at: 2 * day }]);
});

test("conversations the agents have closed aren't offered", () => {
  const list = withConversation([{ id: "old", title: "Old", at: 0 }], { id: "new", title: "New", at: 31 * day });
  expect(list.map((c) => c.id)).toEqual(["new"]);
});
