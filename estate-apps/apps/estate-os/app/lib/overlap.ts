// Places visits that overlap side by side. Adapted from agent-native's Calendar template 0.248.0
// (its app/lib/event-layout.ts), working in minutes on the household's clock.
type Span = { id: string; from: number; to: number };

const SHORTEST = 30; // A shorter visit is still drawn tall enough to read.

export function sideBySide(spans: Span[]) {
  const placed = new Map<string, { left: number; width: number }>();
  const sorted = spans.map((s) => ({ ...s, to: Math.max(s.to, s.from + SHORTEST) })).sort((a, b) => a.from - b.from || b.to - a.to);
  let columns: Span[][] = [];
  let end = -Infinity;
  const finish = () => columns.forEach((column, i) => column.forEach((s) => placed.set(s.id, { left: (i * 100) / columns.length, width: 100 / columns.length })));
  for (const span of sorted) {
    if (span.from >= end) {
      finish();
      columns = [];
    }
    const free = columns.find((column) => column[column.length - 1]!.to <= span.from);
    if (free) free.push(span);
    else columns.push([span]);
    end = Math.max(columns.length === 1 && columns[0]!.length === 1 ? -Infinity : end, span.to);
  }
  finish();
  return placed;
}
