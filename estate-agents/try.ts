// Talk to the Chief of Staff from a terminal: npm run try -- "What's overdue?" [approve|decline]
import { Client } from "eve/client";
import { readReply } from "./agent/lib/receipt-text.ts";
import { WORKING } from "./agent/lib/waiting-text.ts";

const [message = "What needs my attention today?", answer] = process.argv.slice(2);
const client = new Client({ baseUrl: process.env.AGENTS_URL ?? "http://127.0.0.1:2000" });
const started = Date.now();
const { session, delivery } = await client.sessions.create({ message });

async function show(d: typeof delivery) {
  for await (const event of d.stream()) if (event.type === "content.completed" && event.data.value === WORKING) console.log(WORKING);
  const result = await d.result();
  console.log(`[${result.status}, ${Math.round((Date.now() - started) / 1000)}s]`);
  if (!result.interactions.length) {
    const events = [];
    for await (const event of session.stream({ startIndex: 0, follow: false })) events.push(event);
    const { words, receipt } = readReply(events);
    console.log(`${words}\n\n${receipt}`);
  }
  if (result.error) console.log(result.error);
  for (const i of result.interactions) console.log("NEEDS A PERSON:", JSON.stringify(i));
  return result;
}

let result = await show(delivery);
for (let turn = 0; answer && result.interactions.length && turn < 3; turn++) {
  console.log(`> ${answer}`);
  result = await show(await session.respond(result.interactions.map((i) => ({ interactionId: i.interactionId, optionId: answer === "approve" ? "approve" : "deny" }))));
}
