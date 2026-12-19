/**
 * Admission chances. A language model asked for "your odds" makes up a number, so every estimate here
 * starts from a published admission rate (the student's round, else their residency at a public school,
 * else the overall rate), moved for where their SAT and GPA sit in the school's range and for their own
 * high school's record (lib/odds-model.ts). The AI's researched estimate
 * may move it, but only within EST_FACTOR of that starting point, and never past MAX_PERCENT.
 */

import type { College, Workspace } from "./store";
import { collegeGpa } from "./dual-enrollment";
import { transcriptFingerprint } from "./hs-transcript";
import { decisionOf, decisionRound, effectiveRound, findApp, statusInfo, type TrackedApp } from "./tracker";
import { academicPosition, adjustForEarlyDecision, adjustForPosition, blendLocal, researchEarlyRate, residencyRate, ED_ODDS_RATIO, type LocalRecord } from "./odds-model";

export type OddsFactor = { label: string; effect: "up" | "down" | "neutral"; detail: string };

export type AdmissionOdds = {
  /** The estimate, a whole percent. */
  percent: number;
  low: number;
  high: number;
  /** The published-rate starting point the estimate was held to. */
  baseline: number;
  baselineSource: string;
  summary: string;
  factors: OddsFactor[];
  /** https links the research used. */
  sources: string[];
  /** ISO timestamp. */
  estimatedAt: string;
  /** profileFingerprint() of the workspace this was estimated from. Older estimates have none. */
  profileFingerprint?: string;
};

/** What the AI took from the student's whole application, read once per estimate run. */
export type ApplicationRead = {
  summary: string;
  academics: string;
  activities: string;
  essays: string;
  context: string;
  strengths: string[];
  concerns: string[];
  /** ISO timestamp. */
  readAt: string;
  /** profileFingerprint() of the workspace this was read from. */
  profileFingerprint?: string;
};

const DASH = "—";
const field = (v: unknown) => {
  const s = String(v ?? "").trim();
  return s === DASH ? "" : s;
};

/**
 * A short hash of the profile fields an estimate depends on: GPAs (with the 10th-11th grade GPA when set),
 * SAT, ACT, the SAT note (test-optional), intended major, residency, and college courses and transcript grades when saved. Public/hub/Shortlist.jsx computes the same hash to spot stale estimates,
 * so the two must change together.
 */
export function profileFingerprint(ws: Workspace): string {
  const a = ws.applicant || ({} as Workspace["applicant"]);
  const p = ws.profile || ({} as Workspace["profile"]);
  const t = p.testing || ({} as Workspace["profile"]["testing"]);
  const dual = p.coursework?.dualEnrollment || [];
  const transcript = p.coursework?.transcript || [];
  const parts = [
    field(a.gpaUnweighted), field(a.gpaWeighted), field(a.sat) || field(t.sat), field(t.act),
    field(a.satNote) || field(t.satNote), field(p.intended).toLowerCase(), field(p.residency).toUpperCase(),
    // The UCs read the 10th-11th grade GPA. Only when set, so profiles without it keep their old hash.
    ...(field(a.gpaRecent) ? [field(a.gpaRecent)] : []),
    // College courses taken in high school, likewise only when there are some.
    ...(dual.length ? [`dual:${dual.length}:${collegeGpa(dual) ?? ""}`] : []),
    // High school transcript classes and grades, likewise only when there are some.
    ...(transcript.length ? [transcriptFingerprint(transcript, p.coursework?.gpaMethod)] : []),
  ];
  // FNV-1a, 32 bits.
  let h = 0x811c9dc5;
  for (const ch of JSON.stringify(parts)) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export type Baseline = { percent: number; rate: number; source: string };

/** One school to estimate: a shortlist college (key = slug) or a tracked application not on the shortlist (key = "app:<id>"). */
export type OddsTarget = { key: string; college: College; app?: TrackedApp };

/** Shortlist schools, then tracked applications that aren't on the shortlist, with Scorecard numbers when saved. */
export function oddsTargets(ws: Workspace): OddsTarget[] {
  const shortlist: OddsTarget[] = ws.colleges.filter((c) => c.slug).map((c) => ({ key: c.slug, college: c, app: trackedFor(ws, c) }));
  const covered = new Set(shortlist.map((t) => t.app?.id).filter(Boolean));
  const tracked: OddsTarget[] = (ws.tracker?.apps || []).filter((a) => !covered.has(a.id)).map((app) => {
    const stats = ws.schoolStats?.[app.id];
    return {
      key: `app:${app.id}`,
      app,
      college: { slug: `app-${app.id}`, name: app.name, short: app.name, deadline: effectiveRound(app), admit: stats?.admit, satRange: stats?.satRange },
    };
  });
  return [...shortlist, ...tracked];
}

export const EST_FACTOR = 3;
export const MAX_PERCENT = 95;
export const MIN_PERCENT = 1;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const whole = (n: number) => Math.round(n);

export function parsePercent(text: unknown): number | null {
  const m = String(text ?? "").match(/(\d+(?:\.\d+)?)\s*%/);
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 && n <= 100 ? n : null;
}

/** "ED I", "Early Decision II", "SCEA", "Regular" → ED / ED2 / EA / EA2 / REA / RD; "" when unknown. */
export function roundKey(label: unknown): string {
  const s = String(label ?? "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return "";
  if (/\b(REA|SCEA)\b|RESTRICTIVE|SINGLE CHOICE/.test(s)) return "REA";
  const second = /^(ED|EA|EARLY DECISION|EARLY ACTION) ?(II|2)\b/.test(s) || /^(ED|EA)(II|2)\b/.test(s);
  if (/^ED|EARLY DECISION/.test(s)) return second ? "ED2" : "ED";
  if (/^EA|EARLY ACTION/.test(s)) return second ? "EA2" : "EA";
  if (/^RD\b|REGULAR/.test(s)) return "RD";
  return "";
}

/** The tracked application for a shortlisted school, matched by slug, then by name. */
export function trackedFor(ws: Workspace, college: College): TrackedApp | undefined {
  const tracker = ws.tracker;
  if (!tracker?.apps?.length) return undefined;
  return (college.slug ? findApp(tracker, college.slug) : undefined) ?? findApp(tracker, college.name || "");
}

/** The round the student is applying in: the tracker's (or its portal's), else the shortlist's chosen deadline. */
export function chosenRound(college: College, ws: Workspace, tracked?: TrackedApp): string {
  const app = tracked ?? trackedFor(ws, college);
  // A deferred application is estimated for Regular Decision, the round it is read in now.
  return roundKey(app ? decisionRound(app) : "") || roundKey(college.deadline);
}

/**
 * The published starting point, moved for this student (lib/odds-model.ts): the round's rate when the school
 * publishes one, else a public school's rate for the student's residency, else the overall rate; then shifted
 * for where their SAT and GPA sit in the school's range, and blended with how past applicants near them from
 * their own high school fared (`local`). `published` is a rate the AI found and cited this run (a newer
 * Common Data Set, say); it replaces the saved one.
 */
const ED_ROUNDS = new Set(["ED", "ED2"]);
const EA_ROUNDS = new Set(["EA", "EA2", "REA"]);

/**
 * The published rate for the student's round: the shortlist's plan for that round, else (ED II) its ED
 * plan, since schools report ED I and II together, else the research file's early rate.
 */
export function roundRate(college: College, round: string): { rate: number; label: string } | null {
  const plans = college.plans || [];
  const find = (key: string) => {
    const plan = plans.find((p) => roundKey(p.plan) === key);
    return plan ? parsePercent(plan.rate) : null;
  };
  const exact = find(round);
  if (exact !== null) return { rate: exact, label: `${round} admission rate` };
  if (round === "ED2") {
    const ed = find("ED");
    if (ed !== null) return { rate: ed, label: "ED admission rate (ED I and II combined)" };
  }
  if (ED_ROUNDS.has(round)) return researchEarlyRate(college, "ED");
  if (EA_ROUNDS.has(round)) return researchEarlyRate(college, "EA");
  return null;
}

export function baselineFor(college: College, ws: Workspace, published?: { rate: number; label: string }, app?: TrackedApp, local?: LocalRecord): Baseline | null {
  const round = chosenRound(college, ws, app);
  const early = round ? roundRate(college, round) : null;
  const planPct = early ? early.rate : null;
  const residency = planPct === null ? residencyRate(college, ws) : null;
  const overall = parsePercent(college.admit);
  const saved = planPct ?? residency?.rate ?? overall;
  // A researched rate replaces the saved one only when it is plausibly the same kind of number.
  if (published && saved !== null && (published.rate > saved * EST_FACTOR || published.rate < saved / EST_FACTOR)) return null;
  const rate = published ? published.rate : saved;
  if (rate === null || !(rate > 0 && rate <= 100)) return null;
  const label = published ? published.label : early ? early.label : residency ? residency.label : "Overall admission rate";
  const steps = [`${label} ${rate}%`];
  const position = academicPosition(college, ws);
  let estimate = rate;
  // Applying ED where no ED rate is published: the general early-application advantage.
  if (!published && !early && ED_ROUNDS.has(round)) {
    estimate = adjustForEarlyDecision(rate);
    steps.push(`${whole(estimate)}% for applying ${round === "ED2" ? "ED II" : "ED"} (×${ED_ODDS_RATIO} odds; no published ED rate)`);
  }
  if (position) {
    estimate = adjustForPosition(estimate, position.z);
    steps.push(`${whole(estimate)}% for your position (${position.notes.join("; ")})`);
  }
  if (local && local.applicants > 0) {
    estimate = blendLocal(estimate, local);
    steps.push(`${whole(estimate)}% with your high school's record (${local.accepted} of ${local.applicants} near you admitted)`);
  }
  return { percent: clamp(whole(estimate), MIN_PERCENT, MAX_PERCENT), rate, source: steps.join(" → ") };
}

/** How far the AI may move from the baseline. */
export function boundsFor(baseline: number): { min: number; max: number } {
  return {
    min: clamp(Math.ceil(baseline / EST_FACTOR), MIN_PERCENT, MAX_PERCENT),
    max: clamp(whole(Math.min(baseline * EST_FACTOR, baseline + 40)), MIN_PERCENT, MAX_PERCENT),
  };
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

function httpsUrls(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out = new Set<string>();
  for (const s of v) {
    try {
      const u = new URL(String(s));
      if (u.protocol === "https:") out.add(u.toString());
    } catch { /* not a URL */ }
  }
  return [...out].slice(0, 8);
}

function factors(v: unknown): OddsFactor[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((f) => {
    const o = (f ?? {}) as Record<string, unknown>;
    const label = text(o.label, 80);
    const effect = o.effect === "up" || o.effect === "down" ? o.effect : "neutral";
    return label ? [{ label, effect, detail: text(o.detail, 300) } as OddsFactor] : [];
  }).slice(0, 8);
}

export type OddsResult = { ok: true; odds: AdmissionOdds; note: string } | { ok: false; error: string };

/** How far the range reaches each side of an estimate that has no published rate to hold it to. */
export const NO_RATE_SPREAD = 15;

/**
 * A school that publishes no admission rate (University of Toronto) and has none saved: the AI's estimate is
 * kept as given, with a range at least NO_RATE_SPREAD points wide each way, since nothing anchors it.
 */
function unanchoredOdds(ws: Workspace, a: Record<string, unknown>, proposed: number, sources: string[], now: string): OddsResult {
  const summary = text(a.summary, 500);
  if (!summary) return { ok: false, error: "summary is required: one or two sentences on why." };
  const percent = clamp(whole(proposed), MIN_PERCENT, MAX_PERCENT);
  const lowIn = typeof a.low === "number" ? a.low : percent;
  const highIn = typeof a.high === "number" ? a.high : percent;
  return {
    ok: true,
    note: " No published admission rate, so the range is kept wide.",
    odds: {
      percent,
      low: clamp(whole(Math.min(lowIn, percent - NO_RATE_SPREAD)), MIN_PERCENT, percent),
      high: clamp(whole(Math.max(highIn, percent + NO_RATE_SPREAD)), percent, MAX_PERCENT),
      baseline: percent,
      baselineSource: "No published admission rate; the AI's estimate",
      summary,
      factors: factors(a.factors),
      sources,
      estimatedAt: now,
      profileFingerprint: profileFingerprint(ws),
    },
  };
}

/** Turns the AI's set_admission_odds arguments into a saved estimate held to the published rate. */
export function oddsFromArgs(college: College, ws: Workspace, a: Record<string, unknown>, now: string, app?: TrackedApp, local?: LocalRecord): OddsResult {
  const sources = httpsUrls(a.sources);
  // Strict tool schemas make the model fill every field, so 0 means "none found".
  const publishedRate = typeof a.published_rate === "number" && a.published_rate !== 0 ? a.published_rate : NaN;
  const saved = baselineFor(college, ws, undefined, app, local);
  let published: { rate: number; label: string } | undefined;
  if (Number.isFinite(publishedRate)) {
    if (!(publishedRate > 0 && publishedRate <= 100)) return { ok: false, error: "published_rate must be a percent between 0 and 100." };
    // Without web search the AI tends to echo the saved rate back, or pass one it can't source: keep the saved rate then.
    const echoed = saved != null && Math.abs(publishedRate - saved.rate) < 0.6;
    if (!echoed && sources.length) published = { rate: publishedRate, label: text(a.published_rate_label, 80) || "Published admission rate" };
  }
  const base = published ? baselineFor(college, ws, published, app, local) : saved;
  if (!base && published && saved) {
    return { ok: false, error: `published_rate ${published.rate}% is too far from the saved rate for ${college.name}; check that it is an admission rate for this round.` };
  }
  const proposed = typeof a.percent === "number" && Number.isFinite(a.percent) ? a.percent : NaN;
  if (Number.isNaN(proposed)) return { ok: false, error: "percent must be a number." };
  if (!base) return unanchoredOdds(ws, a, proposed, sources, now);
  const { min, max } = boundsFor(base.percent);
  const percent = clamp(whole(proposed), min, max);
  const lowIn = typeof a.low === "number" ? a.low : percent;
  const highIn = typeof a.high === "number" ? a.high : percent;
  const low = clamp(whole(Math.min(lowIn, percent)), MIN_PERCENT, percent);
  const high = clamp(whole(Math.max(highIn, percent)), percent, MAX_PERCENT);
  const summary = text(a.summary, 500);
  if (!summary) return { ok: false, error: "summary is required: one or two sentences on why." };
  const note = percent !== whole(proposed)
    ? ` Held to ${percent}% (from ${whole(proposed)}%): estimates stay between ${min}% and ${max}% of a ${base.percent}% published starting point.`
    : "";
  return {
    ok: true,
    note,
    odds: {
      percent, low, high,
      baseline: base.percent,
      baselineSource: base.source,
      summary,
      factors: factors(a.factors),
      sources,
      estimatedAt: now,
      profileFingerprint: profileFingerprint(ws),
    },
  };
}

export function readFromArgs(a: Record<string, unknown>, now: string, ws?: Workspace): ApplicationRead | null {
  const list = (v: unknown) => (Array.isArray(v) ? v.map((s) => text(s, 200)).filter(Boolean).slice(0, 6) : []);
  const read: ApplicationRead = {
    summary: text(a.summary, 700),
    academics: text(a.academics, 500),
    activities: text(a.activities, 500),
    essays: text(a.essays, 700),
    context: text(a.context, 400),
    strengths: list(a.strengths),
    concerns: list(a.concerns),
    readAt: now,
    ...(ws ? { profileFingerprint: profileFingerprint(ws) } : {}),
  };
  return read.summary ? read : null;
}

/** `note`: the student's decision note (a merit scholarship, honors college, the program admitted to). */
export type DecidedApp = { name: string; slug?: string; round: string; outcome: string; note?: string };

/** Decisions the student has recorded or opened. Unopened portal decisions stay hidden. */
export function knownDecisions(ws: Workspace): DecidedApp[] {
  return (ws.tracker?.apps || []).flatMap((app) => {
    const d = decisionOf(app);
    const note = app.decisionNote?.trim() ? { note: app.decisionNote.trim() } : {};
    if (d.state === "recorded") return [{ name: app.name, slug: app.slug, round: app.round, outcome: statusInfo(app.status).label, ...note }];
    if (d.state === "revealed" && d.portalText) return [{ name: app.name, slug: app.slug, round: app.round, outcome: d.portalText.slice(0, 80), ...note }];
    return [];
  });
}
