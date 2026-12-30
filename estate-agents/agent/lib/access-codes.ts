const KIND = String.raw`\b(?:gate|alarm|door|access|security|entry|garage|lock\s?box|keypad)\s*(?:code|pin|password)s?\b`;
const MENTION = new RegExp(KIND, "i");
const NUMBER = new RegExp(String.raw`(${KIND})(\s*(?:is|was|:|=|#|\())*\s*#?\d{3,10}\b`, "gi");
const TAIL = new RegExp(String.raw`\s+(?:with|using|including|plus)\s+(?:(?!\s(?:with|using|including|plus)\s).)*?${KIND}.*$`, "i");
const LEFTOVER = /\bcode\b|^(?:so|because|for|which|that|in case)\b/i;

const LEFT_OUT = /\b(?:left|leaving|omitted|excluded|removed|not included?)\b.{0,40}\bcodes?\b|\bcodes?\b.{0,40}\b(?:left out|omitted|excluded|removed|not included)\b/i;

const SAYS_INCLUDED = new RegExp(String.raw`\b(?:includ(?:es|ed|ing)|contains?|containing|with|added|mentions?)\b[^.!?\n]{0,40}${KIND}`, "i");
const DENIED = /\b(?:not|no|never|without|left|omitted|excluded|cannot)\b|n['’]t\b/i;

/** Drops "the draft includes your gate code". The code is cut before drafting and the household refuses drafts with one, so it is never true. */
export function withoutCodeInDraft(text: string) {
  if (!SAYS_INCLUDED.test(text) || !/\b(?:draft|message)/i.test(text)) return text;
  const kept = text.replace(/[^.!?\n]*[.!?]?/g, (sentence) => {
    if (!SAYS_INCLUDED.test(sentence) || DENIED.test(sentence)) return sentence;
    // "I've drafted a message with your gate code" is still right about the message.
    const shorter = sentence.replace(new RegExp(String.raw`,?\s+(?:(?:and|which)\s+)?(?:includ(?:es|ed|ing)|contain(?:s|ing)|with|added|mentions?)\b[^.!?]{0,40}${KIND}[^.!?]*`, "i"), "");
    return /\bdrafted\b/i.test(shorter) ? shorter : "";
  }).trim();
  return kept || text;
}

/** Drops "I left the access code out" when the manager never gave or mentioned one. */
export function withoutFalseCodeNote(text: string, managerSaid: string) {
  if (/\b(?:codes?|pin|passwords?|passcodes?)\b/i.test(managerSaid) || !LEFT_OUT.test(text)) return text;
  const kept = text.replace(/[^.!?\n]*[.!?]?/g, (sentence) => (LEFT_OUT.test(sentence) || /^\s*please share (?:it|them|that)\b.*\byourself\b/i.test(sentence) ? "" : sentence)).replace(/\n{3,}/g, "\n\n").trim();
  return kept || text;
}

/** Hides the digits of an access code and keeps the words, so "the gate code keypad is broken" survives. */
const withoutNumbers = (text: string) => text.replace(NUMBER, "$1");

/**
 * Takes access codes out of a hand-off. Told to include a code, the communications helper often refused to
 * write anything at all, so for that helper the whole request to include one is cut and the rest is kept.
 */
export function withoutCodes(helper: string, message: string) {
  if (helper !== "communications" || !MENTION.test(message)) return withoutNumbers(message);
  const sentences = message.split(/(?<=[.!?])\s+|\n+/).flatMap((sentence) => {
    if (!MENTION.test(sentence)) return [sentence];
    const pieces = sentence.split(/(\s*[,;(]\s*(?:(?:and|but|then)\s+)?|\s+(?:and|but)\s+)/);
    let kept = "", cut = false;
    for (let i = 0; i < pieces.length; i += 2) {
      let piece = pieces[i]!;
      if (MENTION.test(piece)) {
        cut = true;
        piece = TAIL.test(piece) ? piece.replace(TAIL, "") : "";
      } else if (cut && LEFTOVER.test(piece)) piece = "";
      if (piece.trim()) kept += (kept ? (pieces[i - 1] ?? "") : "") + piece;
    }
    kept = kept.replace(/[\s,;(]+$/, "").trim();
    if (!/[a-z]/i.test(kept)) return [];
    return [kept[0]!.toUpperCase() + kept.slice(1) + (/[.!?]$/.test(kept) ? "" : ".")];
  });
  return sentences.join(" ").trim() || withoutNumbers(message);
}
