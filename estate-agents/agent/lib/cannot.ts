// Takes out what the Chief of Staff can't do. It can save a draft, but nothing in this app sends one yet,
// and nothing happens after an answer, so it can't promise to do something next either.
const DOING = String.raw`(?:now\s+|also\s+|then\s+|first\s+|just\s+)*`;
const OWN_SENDING = new RegExp(String.raw`\b(?:I|we)(?:\s+(?:can|could|will|would|am going to)|['’](?:ll|d))\s+${DOING}(?:be\s+)?send(?:ing)?\b`, "i");
const OFFERS = /\b(?:like|want|need|prefer) (?:me|us) to (?:also |now )?send\b|\bshall (?:I|we) send\b|\bproceed (?:with|to) send(?:ing)?\b|\bsend (?:it|this|the (?:draft|message))\b[^.!?]*\?\s*$/i;
const WILL_BE_SENT = /\b(?:will|can|to) (?:then )?be sent\b/i;
const WAS_SENT = /\b(?:message|draft|request|it|reply|email)\s+(?:has|have|was|is)(?:\s+(?:now|been|already|successfully))*\s+sent\b|\b(?:I|we)(?:['’]ve|\s+have)?\s+(?:just\s+|now\s+|also\s+)*(?:sent|emailed|messaged|contacted)\b/i;
const DENIED = /\b(?:not|never|nothing|no|cannot|without)\b|n['’]t\b/i;
/** "It is waiting for your approval before it can be sent": the first half is about the draft, so only the rest goes. */
const TAIL = /,?\s*\b(?:before|and then|so|until|when)\s+(?:it|I|we|this|sending)(?:['’]s|['’]ll|\s+is|\s+can(?:\s+be)?|\s+will(?:\s+be)?|\s+gets?)?\s*(?:sen[dt]\b[^.!?\n]*)?(?=[.!?\n]|$)/gi;
const LATER = /\bI(?:['’]ll| will)\s+(?:wait for|let you know|follow up|keep you|get back|update you|check back)\b/i;

const sentences = /[^.!?\n]*(?:[.!?](?!\s|$)[^.!?\n]*)*[.!?]*/g;
const tidy = (text: string) => text.replace(/(\S)[ \t]{2,}(?=\S)/g, "$1 ").replace(/^ (?=\S)|[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();

/** Drops sentences for which `drop` is true. A text with nothing to drop is returned untouched. */
export function without(text: string, drop: (sentence: string) => boolean) {
  let cut = false;
  const kept = text.replace(sentences, (sentence) => (/\w/.test(sentence) && drop(sentence) ? ((cut = true), "") : sentence));
  return cut ? tidy(kept) : text;
}

/** Visits do wait for a yes, in the chat itself. Drafts have nowhere to be approved yet. */
const APPROVAL = /\b(?:(?:still|now|currently)\s+)*(?:a?waiting|pending|ready)\s+(?:for\s+|on\s+)?(?:your\s+|a person['’]s\s+)?(?:approval|review)\b/gi;
const ASKS_APPROVAL = /\b(?:review|approve)\b[^.!?]*\b(?:message|draft|it)\b/i;
const VISIT = /\b(?:visit|booking|appointment|ticket|schedule)\b/i;

function withoutApproval(text: string) {
  if (!/\bdraft|\bmessage\b/i.test(text)) return text;
  const said = text.replace(sentences, (s) => (DENIED.test(s.replace(/\bnot (?:yet )?(?:been )?sent\b/i, "")) || VISIT.test(s) ? s : s.replace(APPROVAL, /\bnot\b[^.]*\bsent\b/i.test(s) ? "saved" : "saved, but not sent").replace(/\b(saved\b.*?),? and (?:is|it['’]s|it is) saved, but not sent/i, "$1, but not sent")));
  return without(said, (s) => ASKS_APPROVAL.test(s) && !VISIT.test(s) && !DENIED.test(s) && !/\bcall|verify\b/i.test(s)) || said;
}

export function withoutSending(text: string) {
  return withoutApproval(withoutSendingWords(text));
}

function withoutSendingWords(text: string) {
  if (!/\bsen[dt]\b|\bsending\b|\bI(?:['’]ll| will)\b|\b(?:emailed|messaged|contacted)\b/i.test(text)) return text;
  // "It will not be sent until you say so" still promises that it can be.
  const trimmed = text.replace(/\b(?:will not|won['’]t|cannot|can['’]t) be sent (?:until|unless|without)\b[^.!?\n]*/gi, "has not been sent").replace(TAIL, (tail) => (/\bsen[dt]/i.test(tail) ? "" : tail));
  return without(trimmed, (s) => LATER.test(s) || (!DENIED.test(s) && (OWN_SENDING.test(s) || OFFERS.test(s) || WILL_BE_SENT.test(s) || WAS_SENT.test(s)))) || "Nothing was sent.";
}
