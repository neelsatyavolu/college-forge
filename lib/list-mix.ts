/**
 * The reach / target / likely counts a student asked for in their own words ("10 reaches, 6 targets and
 * 4 likelies"). They outrank the ambition preset and the supplement counts, and Forge fits the draft to
 * them itself rather than trusting the AI to.
 */
import type { UiSchool } from "./chat-types";
import type { Workspace } from "./store";

export type TierCounts = Record<UiSchool["tier"], number>;

const COUNT = /(\d{1,2})\s*(reach(?:es)?|targets?|likel(?:y|ies)|safet(?:y|ies))\b/gi;
/** Smaller totals are usually a change request ("add 2 reaches, 1 target, 1 likely"), not a whole list. */
const MIN_TOTAL = 8;
const MAX_TOTAL = 30;

export function parseTierCounts(text: string): TierCounts | null {
  const found: Partial<TierCounts> = {};
  for (const [, n, word] of text.matchAll(COUNT)) {
    const tier = /^reach/i.test(word) ? "reach" : /^target/i.test(word) ? "target" : "likely";
    found[tier] = Number(n);
  }
  const { reach, target, likely } = found;
  if (reach === undefined || target === undefined || likely === undefined) return null;
  const total = reach + target + likely;
  return total >= MIN_TOTAL && total <= MAX_TOTAL ? { reach, target, likely } : null;
}

/** The newest per-tier counts the student gave in the onboarding chat, or null. */
export function askedMix(ws: Workspace): TierCounts | null {
  for (const turn of [...(ws.onboarding.interview?.transcript ?? [])].reverse()) {
    const counts = turn.role === "user" ? parseTierCounts(turn.content) : null;
    if (counts) return counts;
  }
  return null;
}
