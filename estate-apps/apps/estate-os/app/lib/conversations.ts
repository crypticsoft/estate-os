// Which conversations this browser has had, for each home. Only an id, a date and the start of the first
// message are kept here. The words stay with the agents, on this Mac.
export type Saved = { id: string; title: string; at: number };

const MONTH = 30 * 86_400_000; // The agents close a conversation after 30 quiet days.
const MOST = 50;

/** Newest first, without the ones too old to continue. */
export function withConversation(list: Saved[], { id, title, at }: Saved): Saved[] {
  const before = list.find((c) => c.id === id);
  return current([{ id, title: before?.title ?? title.replace(/\s+/g, " ").trim().slice(0, 80), at }, ...list.filter((c) => c.id !== id)], at);
}

export const current = (list: Saved[], now: number) => list.filter((c) => now - c.at < MONTH).sort((a, b) => b.at - a.at).slice(0, MOST);

const key = (home: string) => `estate.chief.conversations.${home}`;

export function conversations(home: string): Saved[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key(home)) ?? "[]");
    return Array.isArray(list) ? current(list as Saved[], Date.now()) : [];
  } catch {
    return [];
  }
}

function save(home: string, list: Saved[]) {
  try {
    localStorage.setItem(key(home), JSON.stringify(list));
  } catch {
    // Without storage the conversation still works. It just can't be opened again later.
  }
}

export const remember = (home: string, conversation: Saved) => save(home, withConversation(conversations(home), conversation));
export const forget = (home: string, id: string) => save(home, conversations(home).filter((c) => c.id !== id));

// The one that was open, so a reload returns to it. Empty after "New".
const openKey = (home: string) => `estate.chief.open.${home}`;
export function lastOpen(home: string) {
  try {
    return localStorage.getItem(openKey(home)) || undefined;
  } catch {
    return undefined;
  }
}
export function setOpen(home: string, id?: string) {
  try {
    localStorage.setItem(openKey(home), id ?? "");
  } catch {
    // The same as above.
  }
}
