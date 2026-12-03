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

const MORE = /\b(?:(?:put|add|include|give|want)\b[^.?!]*\b(?:more|extra|additional)|exc?eed|go (?:over|past|beyond))\b/i;
const TIER_WORDS: [UiSchool["tier"], RegExp][] = [["reach", /\breach/i], ["target", /\btarget/i], ["likely", /\b(?:likel|safet)/i]];
const NONE: ReadonlySet<UiSchool["tier"]> = new Set();

/** The newest message with per-tier counts, and everything the student said after it. */
function sinceCounts(ws: Workspace): { counts: TierCounts; later: string[] } | null {
  const said = (ws.onboarding.interview?.transcript ?? []).filter((t) => t.role === "user").map((t) => t.content);
  for (let i = said.length - 1; i >= 0; i--) {
    const counts = parseTierCounts(said[i]);
    if (counts) return { counts, later: said.slice(i + 1) };
  }
  return null;
}

/** The newest per-tier counts the student gave in the onboarding chat, or null. */
export function askedMix(ws: Workspace): TierCounts | null {
  return sinceCounts(ws)?.counts ?? null;
}

/** Tiers the student has since asked to grow past their counts ("add more targets", "exceed the limit"). */
export function openTiers(ws: Workspace): ReadonlySet<UiSchool["tier"]> {
  const asks = sinceCounts(ws)?.later.filter((m) => MORE.test(m)) ?? [];
  if (!asks.length) return NONE;
  return new Set(asks.flatMap((m) => {
    const named = TIER_WORDS.filter(([, re]) => re.test(m)).map(([tier]) => tier);
    if (named.length) return named;
    return /\b(?:limit|schools|colleges)\b/i.test(m) ? TIER_WORDS.map(([tier]) => tier) : [];
  }));
}

const plain = (s: string) => ` ${s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/** Schools the student named after giving their counts: those are never trimmed to fit them. */
export function namedSinceCounts(ws: Workspace, schools: UiSchool[]): string[] {
  const later = plain((sinceCounts(ws)?.later ?? []).join(" . "));
  return schools.filter((s) => {
    const full = plain(s.name);
    const short = full.replace(/ (?:university|college) $/, " ");
    return later.includes(full) || (short.trim().length >= 5 && later.includes(short));
  }).map((s) => s.name);
}
