import { z } from "zod";
import type { ForgeRow } from "./forge-ranking";
import { LISTED_COUNT } from "./forge-list";

/**
 * What the student cares about on the Decision board. Each offer gets a 0-100 score on five things, and the
 * student's weights combine them into one fit score that orders the board and that the AI picks from. Career
 * counts most until they change it. The board shows them as percentages that add up to 100; weights saved any
 * other way are read as their shares.
 */
export const PRIORITIES = ["career", "cost", "switching", "campus", "reputation"] as const;
export type Priority = (typeof PRIORITIES)[number];
export type DecisionWeights = Record<Priority, number>;

export const PRIORITY_LABELS: Record<Priority, string> = {
  career: "Career", cost: "Cost", switching: "Switching majors", campus: "Campus life", reputation: "Reputation",
};
export const PRIORITY_ABOUT: Record<Priority, string> = {
  career: "Jobs, pay, growth and getting rich in your majors",
  cost: "What a year costs after grants: free is 100, $100,000 is 0",
  switching: "How easy it is to move into the major career is scored on",
  campus: "Niche grades for campus, dorms and food",
  reputation: "U.S. News and Forbes ranks",
};
export const DEFAULT_DECISION_WEIGHTS: DecisionWeights = { career: 60, cost: 20, switching: 10, campus: 5, reputation: 5 };

const weight = z.number().int().min(0).max(100);
const allWeights = z.object({ career: weight, cost: weight, switching: weight, campus: weight, reputation: weight }).strict();
/** Some of the weights, as an agent asks for them. */
export const askedWeights = allWeights.partial();
export const decisionWeightsSchema = allWeights
  .refine((w) => PRIORITIES.some((k) => w[k] > 0), "Give at least one priority some weight.");

export function readDecisionWeights(raw: unknown): DecisionWeights {
  const parsed = decisionWeightsSchema.safeParse(raw);
  return parsed.success ? weightShares(parsed.data) : DEFAULT_DECISION_WEIGHTS;
}
export const isDefaultWeights = (w: DecisionWeights) => PRIORITIES.every((k) => w[k] === DEFAULT_DECISION_WEIGHTS[k]);

/** Each priority's share of the total, in whole percents that add up to exactly 100 (largest remainders round up). */
export function weightShares(w: DecisionWeights): DecisionWeights {
  const total = PRIORITIES.reduce((t, k) => t + w[k], 0);
  const exact = PRIORITIES.map((k) => ({ k, down: Math.floor((100 * w[k]) / total), rest: (100 * w[k]) % total }));
  const short = 100 - exact.reduce((t, x) => t + x.down, 0);
  const up = new Set([...exact].sort((a, b) => b.rest - a.rest).slice(0, short).map((x) => x.k));
  return Object.fromEntries(exact.map(({ k, down }) => [k, down + (up.has(k) ? 1 : 0)])) as DecisionWeights;
}

/** A year that costs this much or more scores 0; a free one scores 100. About the highest sticker price today. */
const COST_CEILING = 100_000;
/** Career data's switching levels (SWITCH_LABELS): open, grade bar, most get in, competitive, long shot; 0 is not offered. */
const SWITCH_SCORE: Record<string, number> = { direct: 100, "1": 100, "2": 75, "2.5": 60, "3": 35, "4": 10, "0": 0 };

const fromPlace = (place: number | null | undefined) =>
  place == null ? null : Math.max(0, Math.min(100, (100 * (LISTED_COUNT - place)) / (LISTED_COUNT - 1)));

export type Fit = { score: number; parts: Record<Priority, number | null>; missing: Priority[] };

/** One offer's score on each priority; null where Forge has nothing to go on. */
export function priorityScores(row: ForgeRow | undefined, cost: number | null, switchLevel: string | null): Record<Priority, number | null> {
  // Scored on none of the student's majors: what its other graduates do says nothing about theirs.
  const none = !!row?.offersNone;
  return {
    career: none ? 0 : fromPlace(row?.parts.career),
    cost: cost == null ? null : Math.max(0, 100 * (1 - cost / COST_CEILING)),
    switching: none ? 0 : switchLevel == null ? null : SWITCH_SCORE[switchLevel] ?? null,
    campus: fromPlace(row?.parts.campus),
    reputation: fromPlace(row?.parts.published),
  };
}

/**
 * Weighted scores for a set of offers. Where one offer has no data for a priority it gets the other offers'
 * average there, so a gap neither helps nor hurts it; a priority no offer has data for is left out.
 */
export function fitScores(offers: Record<Priority, number | null>[], weights: DecisionWeights): (Fit | null)[] {
  const mean = Object.fromEntries(PRIORITIES.map((k) => {
    const v = offers.map((o) => o[k]).filter((n): n is number => n != null);
    return [k, v.length ? v.reduce((t, n) => t + n, 0) / v.length : null];
  })) as Record<Priority, number | null>;
  const used = PRIORITIES.filter((k) => weights[k] > 0 && mean[k] != null);
  const total = used.reduce((t, k) => t + weights[k], 0);
  return offers.map((parts) => total ? {
    score: Math.round((10 * used.reduce((t, k) => t + weights[k] * (parts[k] ?? mean[k]!), 0)) / total) / 10,
    parts: Object.fromEntries(PRIORITIES.map((k) => [k, parts[k] == null ? null : Math.round(parts[k]!)])) as Record<Priority, number | null>,
    missing: PRIORITIES.filter((k) => weights[k] > 0 && parts[k] == null),
  } : null);
}
