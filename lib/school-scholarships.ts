import type { Workspace } from "./store";
import { currentLetter, decisionOf, type TrackedApp } from "./tracker";

/**
 * What a school's own scholarships take off a year there. The same award can be saved in several places (the
 * scholarships list, the decision letter, the decision note, the notes) and under different names, so an award of
 * the same yearly amount in another place is the same one unless both have names of their own that differ.
 */
export type SchoolScholarships = {
  /** Yearly dollars of each award with an amount, full-tuition and full-ride ones left out. */
  yearly: number[];
  fullTuition: boolean;
  fullRide: boolean;
};
type Award = { place: number; words: string[]; yearly: number };

const AWARD = /\b(scholarships?|awards?|grants?|fellowships?)\b/i;
/** Money that is borrowed, earned or federal; only that part of a sentence is left out. */
const NOT_SCHOOLS = /\b(loans?|work[- ]study|pell)\b/i;
/** Said about how an award works, not whether it was won. */
const NO_STRINGS = /\b(?:no|without|not)\b(?: \w+){0,3} (?:applications?|essays?|interviews?|deadlines?|fees?|strings)\b/gi;
/** Awards the student hasn't won, or only estimates of one. */
const NOT_WON = /\b(fafsa|css profile|estimated?|net price|apply|application|applied|eligib\w+|consider\w*|might|could|may be|up to|no|not|never|without|cannot|\w+n['’]t|available|offers|declined|denied|rejected|lost|hop\w+|chance|nominat\w+|compet\w+|finalist|if selected|deadline|interview for)\b/i;
const MONEY = String.raw`\$\s?(\d{1,3}(?:,\d{3})+|\d{3,6})(?:\.\d{2})?`;
const YEARLY = new RegExp(String.raw`${MONEY}\s*,?\s*(?:/|per|a|each|every)?\s*(?:academic )?(?:year|yr|annually|yearly)\b`, "gi");
const TERM = new RegExp(String.raw`${MONEY}\s*,?\s*(?:/|per|a|each|every)\s*(semester|quarter)\b`, "gi");
const ANY = new RegExp(MONEY, "g");
const WHOLE = /\b(total|over (?:four|4) years|(?:for|across) (?:all )?(?:four|4) years)\b/i;
const YEARS = 4;
/** No college costs this much a year, so an award above it with no period is a four-year total. */
const MOST_A_YEAR = 100_000;

const num = (s: string) => Number(s.replace(/,/g, ""));
const all = (re: RegExp, s: string) => [...s.matchAll(re)];

/** Yearly amounts in one award's text: a stated yearly amount first, then per term, then a four-year total. */
export function yearlyAmounts(text: string): number[] {
  const yearly = all(YEARLY, text).map((m) => num(m[1]));
  if (yearly.length) return yearly;
  const term = all(TERM, text).map((m) => num(m[1]) * (m[2].toLowerCase() === "quarter" ? 3 : 2));
  if (term.length) return term;
  const bare = all(ANY, text).map((m) => num(m[1]));
  return bare.map((n) => (WHOLE.test(text) || n > MOST_A_YEAR ? Math.round(n / YEARS) : n));
}

/** A note counts only when it records the award: "Dean Scholarship: $10,000 a year", or a verb saying it was given. */
const RECORDED = /^[^$:]*\b(?:scholarships?|awards?|grants?|fellowships?)\b[^$:]*:/i;
const GIVEN = /\b(awarded|received?|won|got|earned|granted|offered|gave|given|includes?|comes? with|came with|admitted with)\b/i;
/** A letter's award with no amount, as Forge copies it into the decision note: "Full tuition scholarship." */
const NAMED_FULL = /^[^$:]*\bfull[- ](?:tuition|ride)\b[^$:]*\b(?:scholarship|award|grant|fellowship)\s*[.!]?$/i;
const FULL_TUITION = /\bfull[- ]tuition\b/i;
const FULL_RIDE = /\bfull[- ]ride\b/i;

const awardLines = (note: string, copied = false) => note.split(/\n|(?<=[.!?;])\s+/).map((s) => s.trim())
  .filter((s) => (AWARD.test(s) || FULL_RIDE.test(s)) && !NOT_WON.test(s.replace(NO_STRINGS, "")) && (RECORDED.test(s) || GIVEN.test(s) || (copied && NAMED_FULL.test(s))));

/** Money the student still pays, next to an award in the same sentence. */
const STILL_OWED = /\b(remaining|balance|costs?|price|owed?|pay(?:ing|ment)?|left|fees?|tuition (?:is|of|was)|budget)\b/i;

/** One text per award in a line: "full tuition scholarship and a $5,000 housing grant" is two. */
function awardsIn(line: string): string[] {
  const parts = line.split(/;\s*|,\s+|\s+(?:and|plus|with|but|leaving)\s+/i).filter((c) => !NOT_SCHOOLS.test(c) && (AWARD.test(c) || !STILL_OWED.test(c)));
  return parts.reduce<string[]>((out, c) => {
    const last = out[out.length - 1];
    // A part that names no award ("$54,000 total") belongs to the one before it, as does one after a bare label.
    return last != null && (!AWARD.test(c) || !AWARD.test(last) || !(last.includes("$") || FULL_TUITION.test(last) || FULL_RIDE.test(last))) ? [...out.slice(0, -1), `${last}, ${c}`] : [...out, c];
  }, []);
}

/** Words that say an award is an award, not which one it is. */
const PLAIN = new Set("scholarship scholarships award awards awarded grant grants fellowship fellowships merit academic university college the a an of and for my i was got won received receive earned offered given gave granted includes include with from in to me per year years annual annually yearly each every semester quarter total over four full tuition ride admitted comes came come been have has school".split(" "));
const ownWords = (line: string) => line.toLowerCase().replace(/['’]s\b/g, "").replace(/\$[\d,.]+/g, " ").split(/[^a-z]+/).filter((w) => w.length > 1 && !PLAIN.has(w));
const differ = (a: string[], b: string[]) => a.length > 0 && b.length > 0 && !a.some((w) => b.includes(w));
const same = (a: Award, b: Award) => a.yearly === b.yearly && (a.place === b.place ? a.words.join() === b.words.join() : !differ(a.words, b.words));

export function schoolScholarships(ws: Workspace, app: TrackedApp): SchoolScholarships {
  const keys = new Set([app.slug, app.collegeId].filter(Boolean));
  const listed = (ws.scholarships || []).filter((s) => s.kind === "school" && s.slug && keys.has(s.slug) && s.status === "won").map((s) => `${s.name}: ${s.amount || ""}`);
  const letter = decisionOf(app).state === "revealed" ? currentLetter(app)?.awards ?? [] : [];
  const places = [listed, letter.map((a) => `${a.name}: ${a.amount} ${a.period}`), awardLines(app.decisionNote || "", true), awardLines(app.notes || "")];
  const lines = places.flat().flatMap(awardsIn);
  const found = places.flatMap((here, place) => here.flatMap(awardsIn).filter((l) => !FULL_TUITION.test(l) && !FULL_RIDE.test(l))
    .flatMap((l): Award[] => yearlyAmounts(l).map((yearly) => ({ place, words: ownWords(l), yearly }))));
  return {
    yearly: found.filter((a, i) => !found.slice(0, i).some((b) => same(a, b))).map((a) => a.yearly),
    fullTuition: lines.some((l) => FULL_TUITION.test(l)), fullRide: lines.some((l) => FULL_RIDE.test(l)),
  };
}

/** How close an amount has to be to tuition to be a full-tuition award said again in dollars. */
const RESTATED = 0.1;

/** What those awards take off one year's price. */
export function takenOff(won: SchoolScholarships, price: number, tuition: number | null): number {
  if (won.fullRide) return price;
  const covered = won.fullTuition ? tuition ?? 0 : 0;
  const rest = won.yearly.filter((n) => !covered || Math.abs(n - covered) > covered * RESTATED);
  return Math.min(price, covered + rest.reduce((t, n) => t + n, 0));
}
