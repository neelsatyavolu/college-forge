/**
 * Checks the chance model against real outcomes: every past applicant in a Maia scattergram import (the
 * student's own high school) is predicted from their GPA and SAT, and the predictions are scored against
 * whether they were admitted. Run it with scripts/odds-backtest.cjs.
 *
 * Models compared, each from the school's overall rate (past applicants' round and residency aren't known):
 * - published: the overall rate alone.
 * - old: the model before lib/odds-model.ts, the rate times 1.25 / 1 / 0.6 for an SAT above / inside /
 *   below the middle 50%.
 * - position: adjustForPosition, from the applicant's SAT and GPA.
 * - position + school: that, blended with the other applicants near them from the same high school
 *   (leave-one-out, so an applicant never predicts themselves).
 */

import type { College, Workspace } from "./store";
import type { ScatterPoint, ScattergramDoc } from "./scattergrams";
import { usNewsRow } from "./college-recommendations";
import { academicPosition, adjustForPosition, blendLocal } from "./odds-model";

export const MODELS = ["published", "old", "position", "position + school"] as const;
export type ModelName = (typeof MODELS)[number];

type Case = { school: string; admitted: boolean; predicted: Record<ModelName, number> };

export type Bin = { from: number; to: number; n: number; predicted: number; actual: number };
export type ModelScore = { model: ModelName; n: number; brier: number; logLoss: number; predicted: number; actual: number; bins: Bin[] };
export type BacktestReport = { schools: number; applicants: number; skipped: number; scores: ModelScore[] };

const BIN_EDGES = [0, 10, 25, 50, 75, 100];
const NEAR_GPA = 0.1;
const NEAR_SAT = 50;
const OLD_FACTOR = { above: 1.25, inside: 1, below: 0.6 } as const;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Only final outcomes count; a deferral isn't one. */
function outcome(p: ScatterPoint): boolean | null {
  if (p.result === "Accepted") return true;
  if (p.result === "Denied" || p.result === "Waitlisted") return false;
  return null;
}

/** Just the fields studentAcademics reads, for one past applicant. */
function pointWorkspace(p: ScatterPoint): Workspace {
  return {
    applicant: { gpaUnweighted: String(p.gpa), gpaWeighted: "", sat: String(p.sat), satNote: "", gpaTrend: "", gpaRecent: "" },
    profile: { testing: { sat: String(p.sat), satNote: "" } },
  } as unknown as Workspace;
}

function oldModel(rate: number, sat: number, range: [number, number] | null, testBlind: boolean): number {
  if (!range || testBlind) return rate;
  const f = sat >= range[1] ? OLD_FACTOR.above : sat >= range[0] ? OLD_FACTOR.inside : OLD_FACTOR.below;
  return clamp(rate * f, 1, 95);
}

function casesFor(slug: string, name: string, points: ScatterPoint[]): Case[] | null {
  const row = usNewsRow(name, slug);
  if (!row?.admitRate) return null;
  const rate = row.admitRate * 100;
  const range: [number, number] | null = row.sat25 && row.sat75 ? [row.sat25, row.sat75] : null;
  const college: College = { slug: row.slug, name: row.name, short: row.name, admit: `${rate}%`, satRange: range ? `${range[0]}-${range[1]}` : undefined };
  const testBlind = row.slug.startsWith("university-of-california-");
  const usable = points.filter((p) => p.gpa != null && p.sat != null && outcome(p) !== null);
  return usable.map((p, i) => {
    const position = academicPosition(college, pointWorkspace(p));
    const positioned = clamp(position ? adjustForPosition(rate, position.z) : rate, 1, 95);
    const near = usable.filter((q, j) => j !== i && Math.abs(q.gpa! - p.gpa!) <= NEAR_GPA && Math.abs(q.sat! - p.sat!) <= NEAR_SAT);
    const local = { applicants: near.length, accepted: near.filter((q) => outcome(q)).length };
    return {
      school: row.slug,
      admitted: outcome(p)!,
      predicted: {
        published: clamp(rate, 1, 95),
        old: oldModel(rate, p.sat!, range, testBlind),
        position: positioned,
        "position + school": clamp(blendLocal(positioned, local), 1, 95),
      },
    };
  });
}

function score(model: ModelName, cases: Case[]): ModelScore {
  const n = cases.length;
  let brier = 0, logLoss = 0, predicted = 0, actual = 0;
  for (const c of cases) {
    const p = c.predicted[model] / 100;
    const y = c.admitted ? 1 : 0;
    brier += (p - y) ** 2;
    logLoss -= y * Math.log(p) + (1 - y) * Math.log(1 - p);
    predicted += p;
    actual += y;
  }
  const bins = BIN_EDGES.slice(0, -1).map((from, k) => {
    const to = BIN_EDGES[k + 1];
    const inBin = cases.filter((c) => c.predicted[model] >= from && (c.predicted[model] < to || (to === 100 && c.predicted[model] <= 100)));
    return {
      from, to, n: inBin.length,
      predicted: inBin.length ? inBin.reduce((s, c) => s + c.predicted[model], 0) / inBin.length : 0,
      actual: inBin.length ? (100 * inBin.filter((c) => c.admitted).length) / inBin.length : 0,
    };
  });
  return { model, n, brier: brier / n, logLoss: logLoss / n, predicted: (100 * predicted) / n, actual: (100 * actual) / n, bins };
}

export function backtest(doc: ScattergramDoc): BacktestReport {
  const cases: Case[] = [];
  let schools = 0, skipped = 0;
  for (const c of Object.values(doc.colleges)) {
    const got = casesFor(c.slug, c.name, c.points);
    if (!got) { skipped += 1; continue; }
    if (got.length) schools += 1;
    cases.push(...got);
  }
  return { schools, applicants: cases.length, skipped, scores: cases.length ? MODELS.map((m) => score(m, cases)) : [] };
}

const f1 = (n: number) => n.toFixed(1);
const f3 = (n: number) => n.toFixed(3);

/** A plain-text report. Lower Brier and log loss are better; predicted should match actual. */
export function formatReport(r: BacktestReport): string {
  if (!r.applicants) return `No usable applicants (${r.skipped} schools had no published rate).`;
  const lines = [
    `${r.applicants} past applicants with GPA, SAT and a final result, at ${r.schools} schools (${r.skipped} schools skipped: no published rate).`,
    "",
    "model               Brier   log loss   mean predicted   actual admitted",
    ...r.scores.map((s) => `${s.model.padEnd(18)}  ${f3(s.brier)}   ${f3(s.logLoss)}      ${f1(s.predicted).padStart(5)}%          ${f1(s.actual)}%`),
    "",
    "Calibration (predicted range: applicants, mean predicted -> actually admitted):",
  ];
  for (const s of r.scores) {
    lines.push(`  ${s.model}: ` + s.bins.filter((b) => b.n).map((b) => `${b.from}-${b.to}%: ${b.n}, ${f1(b.predicted)} -> ${f1(b.actual)}`).join(" | "));
  }
  return lines.join("\n");
}
