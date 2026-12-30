/** `saved`: drafts this conversation saved. `waiting`: drafts of any age waiting for approval. */
export type Drafts = { saved: number; waiting: number };

const NEW = /\b(?:drafted|(?:created|prepared|saved|written|made) (?:a|the|your) (?:new )?draft|draft (?:has been|was|is) (?:saved|created|prepared|written))\b/i;
const EXISTS = /\b(?:draft|message)\b.{0,80}\b(?:waiting|awaiting|pending|ready)\b.{0,20}\b(?:approv|review)/i;
const NOT_A_CLAIM = /\b(?:no|not|never|nothing|cannot|unable|once|if|will|would|could|can|should|shall)\b|n't\b|'ll\b|\?\s*$/i;

const lines = (text: string) => text.split(/(?<=[.!?])\s+|\n+/);
const isFalse = (line: string, { saved, waiting }: Drafts) => !NOT_A_CLAIM.test(line) && ((NEW.test(line) && !saved) || (EXISTS.test(line) && !saved && !waiting));

export const mentionsDraft = (text: string) => NEW.test(text) || EXISTS.test(text);
export const claimsMissingDraft = (text: string, drafts: Drafts) => lines(text).some((line) => isFalse(line, drafts));

/** The last resort, when the model repeats a false claim: the false lines go and the truth is added. */
export const correctDraftClaims = (text: string, drafts: Drafts) =>
  [...lines(text).filter((line) => line.trim() && !isFalse(line, drafts)), "No draft was saved."].join("\n");

export const CORRECTION =
  "[Automatic check of the household records] No draft was saved in this conversation. If the manager asked for a message to a vendor, pass it to `communications` now. Otherwise answer again without saying there is a draft. Don't mention this check.";
