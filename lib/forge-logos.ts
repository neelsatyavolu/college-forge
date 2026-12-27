/** Logos for schools in the rankings: the published lists already carry most, matched by name; the rest are named here. */
import officialJson from "../public/data/official-rankings.json";
import { schoolLogo } from "./catalog";

const key = (name: string) => name.toLowerCase().replace(/&/g, "and").replace(/\bthe\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
const lists = (officialJson as unknown as { lists: Record<string, { name: string; logo: string | null }[]> }).lists;
const BY_NAME = new Map(Object.values(lists).flat().flatMap((e) => (e.logo ? [[key(e.name), e.logo] as const] : [])));
/** Scorecard id → file in public/logos, for schools on no published list Forge copies. */
const BY_ID: Record<number, string> = {
  117946: "lmu", 145725: "iit", 104179: "arizona", 127060: "du", 122755: "sjsu", 209542: "oregonstate", 229115: "ttu", 212009: "dickinson", 190567: "ccny", 190664: "qc",
};

export function rankingLogo(id: number, name: string): string | null {
  return BY_NAME.get(key(name)) ?? (BY_ID[id] ? `/logos/${BY_ID[id]}.png` : schoolLogo(undefined, name) ?? null);
}
