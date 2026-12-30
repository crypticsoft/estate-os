import { without } from "./cannot.ts";
import type { ActionName } from "../../household/actions.ts";

/** What this conversation really saved: `now` while answering this message, `earlier` before it. */
export type Saved = { now: { action: ActionName; line: string }[]; earlier: ActionName[] };
/** The manager's latest message, and the helpers called for it so far. */
export type Turn = { asked: string; helpers: string[] };

type Kind = { helper?: string; saves: ActionName[] | "any"; /** Safe to try once more: no person was asked, so nobody said no. */ again?: true };
const LOG: Kind = { helper: "assets", saves: ["log_service", "close_ticket", "update_ticket", "save_renewal", "save_asset"], again: true };
const BOOK: Kind = { helper: "scheduling", saves: ["schedule_visit", "create_schedule"] };
const OPEN: Kind = { helper: "tickets", saves: ["create_ticket"], again: true };
const CLOSE: Kind = { helper: "tickets", saves: ["close_ticket", "update_ticket"] };
const ANY: Kind = { saves: "any" };

const VERBS: [RegExp, Kind, needs?: RegExp][] = [
  [/logged|recorded|noted/, LOG],
  [/booked|scheduled|rescheduled/, BOOK],
  [/opened/, OPEN, /\bticket/i],
  [/closed|completed|marked|skipped/, CLOSE, /\bticket/i],
  // "The filter was changed" is about the work, not the records, so these need a record to be named.
  [/moved|added|updated|changed|saved|created|set up|removed|labell?ed/, ANY, /\b(tickets?|visits?|appointments?|records?|assets?|history|labels?|schedules?|renewals?|reminders?|calendar|warranty)\b/i],
];
const WORDS = VERBS.map(([v]) => v.source).join("|");
const SOFTLY = String.raw`(?:\s+(?:now|just|also|successfully|already|since|then))*`;
const OWN = new RegExp(String.raw`\b(?:I|we)(?:'ve|’ve|\s+have)?${SOFTLY}\s+(${WORDS})\b`, "i");
const PASSIVE = new RegExp(String.raw`\b(?:has|have|was|were|is|are)(?:\s+been)?${SOFTLY}(?:\s+been)?${SOFTLY}\s+(${WORDS})\b`, "i");
// "Ticket opened." or "Gutter cleaning booked for Monday": a report with the small words left out.
const SHORT = new RegExp(String.raw`^\W*(?:successfully\s+)?(?:[\w'’-]+\s+){0,7}?(${WORDS})\b`, "i");
const DONE = /^\W*(?:all\s+)?(?:done|all set|taken care of)\b(?!\s+by\b)\s*(?:[.!:,–—-]|$)/i;

const NEGATED = /\b(?:no|not|never|nothing|none|cannot|can|could|unable|will|would|should|shall|may|might|to be|declined|refused|failed|without)\b|n['’]t\b|['’]ll\b/i;
const CONDITIONAL = /\b(?:if|once|until|unless|when|after|before|whether)\b/i;
const QUOTED = /\b(?:email|message|vendor|they)\b.{0,40}\b(?:says?|said|asks?|claims?|contain(?:s|ed)|mentions?)\b/i;
const ABOUT_DRAFT = /\bdraft|\bmessage\b/i;

const lines = (text: string) => text.split(/(?<=[.!?])\s+|\n+/);

/** "What is booked?" is answered from the records. "Can you book it?" and "Did you book it?" are about the agent's own work. */
export const onlyAsks = (asked: string) =>
  lines(asked).filter((l) => /\w/.test(l)).every((l) => /\?\s*$/.test(l) && !/\b(?:can|could|would|will|did|have) (?:you|we)\b(?! (?:have|got|spen[dt]|need|own)\b)|\bplease\b/i.test(l));

const PROMISE = /\b(?:I['’]ll|I will|let me|I['’]m going to|I am going to|I need to|now I)\s+(?:now\s+|also\s+|then\s+|first\s+|just\s+)*(draft|write|message|ask|log|record|open|create|book|schedule|pass)\b/i;
const PROMISED: [RegExp, string][] = [[/draft|write|message|ask/i, "communications"], [/log|record/i, "assets"], [/open|create/i, "tickets"], [/book|schedule/i, "scheduling"]];

const promises = (line: string) => {
  const verb = PROMISE.exec(line)?.[1];
  return verb && !/\?\s*$/.test(line) && !CONDITIONAL.test(line) && !/\b(?:need|like|want) (?:you|me|your)\b/i.test(line) ? verb : undefined;
};

/** The helper a finished answer says it will use next. An answer is the end of the turn, so nothing would ever happen. */
export function brokenPromise(text: string, { helpers }: Turn): string | undefined {
  for (const line of lines(text)) {
    const verb = promises(line);
    if (!verb) continue;
    const helper = PROMISED.find(([v]) => v.test(verb))?.[1] ?? "communications";
    // A person may have declined a booking, so that one is never tried twice.
    if (helpers.filter((h) => h === helper).length < (helper === "scheduling" ? 1 : 2)) return helper;
  }
}
/** The last resort: a promise nobody will keep is cut, and replaced with where things stand. */
export function withoutBrokenPromises(text: string, saved: number) {
  const kept = without(text, (line) => Boolean(promises(line)));
  return kept === text ? text : [kept, saved ? "" : "Nothing was drafted or saved."].filter(Boolean).join("\n\n") || text;
}
export const promiseCorrection = (helper: string) =>
  `[Automatic check. The manager can't see this.] Your answer ends by saying what you will do next, but nothing happens after an answer. If the manager asked for it, call the \`${helper}\` tool now and write nothing. Otherwise answer the manager again, without promising anything.`;

type Claim = { kind: Kind; /** Could be a true statement about older records, so it is questioned but never cut. */ unsure: boolean };

function claimsIn(line: string, asked: string): Claim[] {
  if (/\?\s*$/.test(line) || CONDITIONAL.test(line)) return [];
  const found: Claim[] = [];
  if (DONE.test(line) && !onlyAsks(asked)) found.push({ kind: ANY, unsure: false });
  let denied = false;
  for (const [i, clause] of line.split(/([;,–—]\s+|\s+(?:but|so|and)\s+)/).entries()) {
    if (i % 2) {
      // "I didn't open a ticket and book a visit" denies both; a new clause starts afresh.
      if (!/\band\b/.test(clause)) denied = false;
      continue;
    }
    if (ABOUT_DRAFT.test(clause)) continue;
    const own = OWN.exec(clause);
    const match = own ?? (onlyAsks(asked) || QUOTED.test(line) ? null : (PASSIVE.exec(clause) ?? SHORT.exec(clause)));
    if (!match) continue;
    if (denied && !PASSIVE.test(clause)) continue;
    denied = NEGATED.test(clause.slice(0, match.index + match[0].length));
    if (denied || /^\s+(?:nothing|no)\b/i.test(clause.slice(match.index + match[0].length))) continue;
    const verb = match[1]!.toLowerCase();
    const [, kind, needs] = VERBS.find(([v]) => new RegExp(`^(?:${v.source})$`).test(verb))!;
    // A helper's own first-person claim is about its work whatever it names.
    if (needs && !needs.test(line) && !own) continue;
    const unsure = /\balready\b/i.test(match[0]) || (verb === "noted" && Boolean(own)) || (verb === "scheduled" && /^(?:is|are)\b/i.test(match[0]) && !/\bnow\b/i.test(match[0]));
    found.push({ kind: verb === "noted" && /\bticket/i.test(line) ? ANY : kind, unsure });
  }
  return found;
}

const covers = (kind: Kind, actions: ActionName[]) => (kind.saves === "any" ? actions.length > 0 : kind.saves.some((a) => actions.includes(a)));
const isUnsaved = (claim: Claim, saved: Saved) => !covers(claim.kind, saved.now.map((s) => s.action));
/** Saved for an earlier message, so "I logged that" may well be true. Worth asking about, not worth cutting. */
const isFalse = (claim: Claim, saved: Saved) => !claim.unsure && isUnsaved(claim, saved) && !covers(claim.kind, saved.earlier);

export const unsavedClaims = (text: string, saved: Saved, asked: string) => lines(text).flatMap((l) => claimsIn(l, asked)).filter((c) => isUnsaved(c, saved));
export const falselySaysSaved = (text: string, saved: Saved, asked: string) => lines(text).some((l) => claimsIn(l, asked).some((c) => isFalse(c, saved)));

/** The last resort, when the model repeats a false claim: the false lines go and the truth is added. */
export function correctSavedClaims(text: string, saved: Saved, asked: string) {
  if (!falselySaysSaved(text, saved, asked)) return text;
  const kept = lines(text).filter((l) => l.trim() && !claimsIn(l, asked).some((c) => isFalse(c, saved)));
  return [...kept, saved.now.length ? "Not everything you asked for was saved. The receipt shows what was." : "Nothing was saved for this message."].join("\n");
}

/** What the model is told. It is sent back to a helper only when that can't repeat a request a person turned down. */
export function savedCorrection(claims: Claim[], saved: Saved, { helpers }: Turn) {
  const helper = claims.map((c) => c.kind).find((k) => k.helper && helpers.filter((h) => h === k.helper).length < (k.again ? 2 : 1))?.helper;
  const facts = saved.now.length ? `For this message, only this was saved: ${saved.now.map((s) => s.line).join(" ")}` : "Nothing has been saved for this message.";
  const next = helper
    ? `The work still has to be done: call the \`${helper}\` tool now, with every detail the manager gave, and write nothing. Only if they didn't ask for it, answer`
    : "Don't call a helper again. Answer";
  return `[Automatic check of the household records. The manager can't see this.] ${facts} Your answer says otherwise. ${next} the manager again, saying only what was saved, and what was not.`;
}
