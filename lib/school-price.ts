import type { SchoolResearch } from "./school-research";
import { schoolPlace } from "./college-recommendations";
import { federalSchool } from "./federal-data";
import { stateCode } from "./profile-fields";

/**
 * A year's full price before any aid, for where this student lives. Forge's research files carry the current
 * year's figure as text ("NJ resident $41,332; non-resident $62,782"); the federal figure is a couple of years
 * older but structured, so it checks the text and stands in where the text has only tuition or no figure.
 */
export type FullPrice = { amount: number; tuition: number | null; kind: "resident" | "nonresident" | "private" };

const NONRESIDENT = /out[- ]of[- ]state|non[- ]?(?:[A-Z][A-Za-z]+ )?residents?\b/i;
const DOLLARS = /\$\s?(\d{1,3}(?:,\d{3})+|\d{4,6})/;
/** How far this year's published price can sit from the federal one before it's read as a different figure. */
const NEAR = { low: 0.85, high: 1.35 };

const amountIn = (text: string): number | null => {
  const m = DOLLARS.exec(text);
  return m ? Number(m[1].replace(/,/g, "")) : null;
};

/** The resident (first) or nonresident price in a research file's sticker_cost text. */
export function priceInText(value: string, nonresident: boolean): number | null {
  const clause = value.split(/[;/|]\s*|,\s|\)\s*/).find((c) => NONRESIDENT.test(c) === nonresident && amountIn(c) != null);
  return clause ? amountIn(clause) : null;
}

/** Where a college is and whether it's public, from Forge's list or the federal file. */
export function placeOf(name: string, slug?: string): { state: string; isPublic: boolean } | null {
  const known = schoolPlace(name, slug);
  if (known) return known;
  const s = federalSchool(name);
  return s ? { state: s.state, isPublic: s.control === "public" } : null;
}

export function fullPrice(name: string, slug: string | undefined, research: SchoolResearch | null, residency: string | undefined, international = false): FullPrice | null {
  const place = placeOf(name, slug);
  const home = residency ? stateCode(residency) : null;
  // A public college charges by home state; without one, either price could be the wrong one.
  if (place?.isPublic && !home && !international) return null;
  const nonresident = !!place?.isPublic && (international || (!!home && place.state !== home));
  const fed = federalSchool(name)?.cost;
  const [checked, tuition] = [fed?.[nonresident ? 1 : 0] ?? null, fed?.[nonresident ? 3 : 2] ?? null];
  const text = research?.facts.find((f) => f.key === "sticker_cost")?.value;
  const stated = text ? priceInText(text, nonresident) : null;
  const usable = stated != null && (checked == null || (stated >= checked * NEAR.low && stated <= checked * NEAR.high));
  const amount = usable ? stated : checked;
  return amount == null ? null : { amount, tuition, kind: nonresident ? "nonresident" : place?.isPublic ? "resident" : "private" };
}
