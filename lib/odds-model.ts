/**
 * The deterministic part of a chance estimate, applied to a published admission rate before the AI sees it.
 * A published rate describes the whole applicant pool, so on its own it underrates a student whose numbers
 * sit high in the school's range. Three corrections, each from data rather than from the AI:
 *
 * 1. Residency: a public university's in-state or out-of-state rate when the research file publishes one.
 * 2. Academic position: where the student's SAT and unweighted GPA fall in the school's reported range, as a
 *    shift in log-odds. The constants in ACADEMIC are fixed for every school, set before looking at any
 *    student's results.
 * 3. The student's own high school: how past applicants near their GPA and SAT fared there (Maia
 *    scattergrams), blended in as LOCAL_WEIGHT pseudo-applicants so a small sample moves it only a little.
 */

import type { College, Workspace } from "./store";
import { schoolPlace, studentAcademics, usNewsRow } from "./college-recommendations";
import { loadSchoolResearch } from "./school-research";

export const ACADEMIC = {
  /** Odds ratio for a student at the middle of the enrolled class's range versus an average applicant. */
  medianOddsRatio: 1.5,
  /** Log-odds per standard deviation of position, at very selective schools (≤ slopeFrom % admitted)... */
  slopeSelective: 0.6,
  /** ...rising to this at less selective ones (≥ slopeTo %), where numbers decide more of the outcome. */
  slopeOpen: 1.2,
  slopeFrom: 10,
  slopeTo: 50,
  /** Positions are capped so one number can't run away with the estimate. */
  zMin: -2.5,
  zMax: 2,
  /** Spread of admitted students' unweighted GPA, and the cap on GPA position (4.0 is a ceiling, not a signal). */
  gpaSd: 0.25,
  gpaZMax: 1,
  /** Weight on the SAT when both SAT and GPA are compared. */
  satWeight: 0.6,
} as const;

/** How many applicants the published estimate counts as when blended with the high school's record. */
export const LOCAL_WEIGHT = 8;

/** Past applicants from the student's high school near their GPA and SAT, and how many were admitted. */
export type LocalRecord = { applicants: number; accepted: number };

export type Position = { z: number; notes: string[] };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
/** The normal distribution's interquartile range is 1.349 standard deviations. */
const IQR_SD = 1.349;

const isTestBlind = (slug: string | undefined) => !!slug?.startsWith("university-of-california-");

function band(text: unknown): [number, number] | null {
  const m = String(text ?? "").replace(/,/g, "").match(/(\d{3,4})\D+(\d{3,4})/);
  if (!m) return null;
  const lo = Number(m[1]), hi = Number(m[2]);
  return lo >= 400 && hi <= 1600 && hi > lo ? [lo, hi] : null;
}

/**
 * Where the student sits in the school's admitted range, in standard deviations (0 = the middle). Null when
 * neither SAT nor GPA can be compared.
 */
export function academicPosition(college: College, ws: Workspace): Position | null {
  const acad = studentAcademics(ws);
  const row = usNewsRow(college.name || "", college.slug);
  const notes: string[] = [];
  let satZ: number | null = null;
  const range = band(college.satRange) ?? (row?.sat25 && row?.sat75 ? [row.sat25, row.sat75] as [number, number] : null);
  if (acad.sat !== null && range && !isTestBlind(college.slug)) {
    const mid = (range[0] + range[1]) / 2;
    satZ = clamp((acad.sat - mid) / ((range[1] - range[0]) / IQR_SD), ACADEMIC.zMin, ACADEMIC.zMax);
    notes.push(`SAT ${acad.sat} vs ${range[0]}–${range[1]}`);
  }
  let gpaZ: number | null = null;
  const gpa = isTestBlind(college.slug) && acad.gpaRecent !== null ? acad.gpaRecent : acad.gpa;
  if (gpa !== null && row?.gpa != null && !row.gpaWeighted) {
    gpaZ = clamp((gpa - row.gpa) / ACADEMIC.gpaSd, ACADEMIC.zMin, ACADEMIC.gpaZMax);
    notes.push(`GPA ${gpa} vs ${row.gpa.toFixed(2)} average`);
  }
  if (satZ === null && gpaZ === null) return null;
  const z = satZ !== null && gpaZ !== null ? ACADEMIC.satWeight * satZ + (1 - ACADEMIC.satWeight) * gpaZ : (satZ ?? gpaZ)!;
  return { z, notes };
}

/** The published rate (a percent) moved for academic position. */
export function adjustForPosition(ratePercent: number, z: number): number {
  const r = clamp(ratePercent / 100, 0.001, 0.999);
  const t = clamp((ratePercent - ACADEMIC.slopeFrom) / (ACADEMIC.slopeTo - ACADEMIC.slopeFrom), 0, 1);
  const slope = ACADEMIC.slopeSelective + t * (ACADEMIC.slopeOpen - ACADEMIC.slopeSelective);
  return 100 * sigmoid(logit(r) + Math.log(ACADEMIC.medianOddsRatio) + slope * z);
}

/** The estimate (a percent) blended with the high school's record: LOCAL_WEIGHT pseudo-applicants at the estimate. */
export function blendLocal(percent: number, local: LocalRecord | undefined): number {
  if (!local || local.applicants < 1) return percent;
  return (100 * local.accepted + LOCAL_WEIGHT * percent) / (local.applicants + LOCAL_WEIGHT);
}

const pct = (text: string, re: RegExp) => {
  const m = text.match(re);
  const n = m ? Number(m[1]) : NaN;
  return n > 0 && n <= 100 ? n : null;
};

/**
 * A public university's admission rate for the student's residency, from the research file's
 * residency_admit_rate fact (or, in older files, admit_rate): "In-state 52.9% (...), out-of-state 40.4% (...)". Null for private schools, unknown residency, or
 * no published split.
 */
export function residencyRate(college: College, ws: Workspace): { rate: number; label: string } | null {
  const residency = String(ws.profile?.residency ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(residency)) return null;
  const place = schoolPlace(college.name || "", college.slug);
  if (!place?.isPublic) return null;
  const facts = (college.research ?? loadSchoolResearch(college.slug) ?? loadSchoolResearch(college.name || ""))?.facts || [];
  // The CDS C1 residency fact first; older files put the split inside admit_rate.
  const fact = facts.find((f) => f.key === "residency_admit_rate")?.value ?? facts.find((f) => f.key === "admit_rate")?.value;
  if (!fact) return null;
  const inState = place.state === residency;
  const rate = inState
    ? pct(fact, /in[- ]state\D{0,12}?(\d+(?:\.\d+)?)\s*%/i)
    : pct(fact, /out[- ]of[- ]state\D{0,12}?(\d+(?:\.\d+)?)\s*%/i) ?? pct(fact, /non[- ]?resident\D{0,12}?(\d+(?:\.\d+)?)\s*%/i);
  return rate === null ? null : { rate, label: inState ? "In-state admission rate" : "Out-of-state admission rate" };
}

/**
 * Odds ratio for applying binding Early Decision where the school publishes no ED rate, fixed a priori:
 * Avery, Fairbanks & Zeckhauser (The Early Admissions Game, 2003) found applying early worth about as
 * much as 100 more SAT points. Published ED rates are higher still, but they include recruited athletes
 * and legacies, so only the published rate itself is used when there is one.
 */
export const ED_ODDS_RATIO = 1.6;

/** The rate (a percent) with the odds multiplied for an ED application. */
export function adjustForEarlyDecision(ratePercent: number): number {
  const r = clamp(ratePercent / 100, 0.001, 0.999);
  return 100 * sigmoid(logit(r) + Math.log(ED_ODDS_RATIO));
}

/**
 * The early-round rate from the research file's ed_admit_rate fact, for "ED" (ED I and II: the Common
 * Data Set reports them combined) or "EA" (EA, REA, SCEA). Null when the fact is about the other kind,
 * names both, or isn't there.
 */
export function researchEarlyRate(college: College, kind: "ED" | "EA"): { rate: number; label: string } | null {
  const facts = (college.research ?? loadSchoolResearch(college.slug) ?? loadSchoolResearch(college.name || ""))?.facts || [];
  const value = facts.find((f) => f.key === "ed_admit_rate")?.value;
  if (!value) return null;
  const isEd = /\bED\b|early decision/i.test(value);
  const isEa = /\b(R?EA|SCEA)\b|early action|restrictive/i.test(value);
  if (isEd === isEa || (kind === "ED" ? !isEd : !isEa)) return null;
  const rate = pct(value, /(\d+(?:\.\d+)?)\s*%/);
  if (rate === null) return null;
  return { rate, label: kind === "ED" ? "ED admission rate (ED I and II combined)" : "Early action admission rate" };
}
