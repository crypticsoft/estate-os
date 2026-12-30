const add = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const long = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", dateStyle: "full" });

/** The dates people mean, worked out here because the model gets date sums wrong. */
export function todayText(today: string) {
  const monday = add(today, (8 - new Date(`${today}T00:00:00Z`).getUTCDay()) % 7 || 7);
  return [
    `Today is ${long(today)} (${today}). Use only these dates, never a year from memory.`,
    `- Tomorrow: ${add(today, 1)}`,
    `- This week: ${today} to ${add(monday, -1)}`,
    `- Next week: ${monday} to ${add(monday, 6)}`,
    `- The next 7 days: ${today} to ${add(today, 7)}`,
    `- The next 30 days: ${today} to ${add(today, 30)}`,
  ].join("\n");
}
