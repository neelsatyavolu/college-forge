import type { Workspace } from "./store";
import type { TrackedApp } from "./tracker";
import { schoolLogo } from "./catalog";
import { majorKeysOf, matchSchoolId, SWITCH_LABELS, type CareerData, type CareerSchool } from "./career-ranking";
import { forgeList, LISTED_COUNT, MAJOR_KEYS, majorLabel, picksFor, rankFor, summaryOf } from "./forge-list";
import type { ForgeRow, Pillar } from "./forge-ranking";
import { expandAlias } from "./college-aliases";
import { studentFacts } from "./list-facts";
import { fullPrice, type FullPrice, placeOf } from "./school-price";
import { loadSchoolResearch } from "./school-research";
import { schoolScholarships, takenOff } from "./school-scholarships";
import { boardApps, boardFingerprint, schoolAwards, standingOf, type Standing } from "./decision-board-inputs";
import { readSavedPicks, type DecisionPicks } from "./decision-picks";
import { DEFAULT_DECISION_WEIGHTS, fitScores, PRIORITIES, PRIORITY_ABOUT, PRIORITY_LABELS, priorityScores, readDecisionWeights, type DecisionWeights, type Fit, type Priority } from "./decision-weights";

/**
 * The Decision board: every school that admitted the student (waitlisted and deferred ones marked), side by
 * side with what the rankings say, what a year would cost, and the student's own notes. No AI and no I/O
 * beyond Forge's bundled research files. Offers are ordered by fit: the student's own weights on career, cost,
 * switching majors, campus life and reputation (lib/decision-weights.ts). The List tab's ranking is unaffected.
 */

/** A part of the ranking counts as an advantage in the top quarter of schools and a disadvantage in the bottom one. */
export const EDGE_SHARE = 0.25;
const PILLAR_NAMES: Record<Pillar, string> = { pay: "Pay", job: "Getting a job", rich: "Getting rich", growth: "Pay growth" };
const MAX_TARGETS_SHOWN = 4;

export type BoardCost = { amount: number; basis: "offer" | "income" | "sticker" | "average"; label: string };
export type BoardSwitch = { major: string; level: string; label: string };

export type BoardSchool = {
  id: string;
  name: string;
  logo: string | null;
  standing: Standing;
  /** Picks only come from admitted and committed schools. */
  pickable: boolean;
  position: number | null;
  /** The same place; kept for released iPhone apps, which read this name. */
  average: number | null;
  rankSummary: string;
  /** False when the ranking has no data for this school: nothing to judge it on, not a weakness. */
  careerCovered: boolean;
  pros: string[];
  cons: string[];
  switch: BoardSwitch[];
  cost: BoardCost | null;
  costNote: string;
  aidOffer: TrackedApp["aidOffer"] | null;
  awards: { name: string; amount: string }[];
  notes: string;
  decisionNote: string;
  /** Score out of 100 on the student's priorities, and on each one; null for waitlisted and deferred schools. */
  fit: Fit | null;
};

export type DecisionBoardView = {
  schools: BoardSchool[];
  picks: DecisionPicks | null;
  /** The saved picks were made before something they read changed. */
  stale: boolean;
  fingerprint: string;
  /** The majors the board judges by ("Computer science"), switch-to majors first. */
  targets: string[];
  weights: DecisionWeights;
  defaults: DecisionWeights;
  priorities: { key: Priority; label: string; about: string }[];
};

type CareerInput = CareerData & { schools: CareerSchool[] };

function careerIdOf(ws: Workspace, app: TrackedApp, schools: CareerSchool[]): number | null {
  const c = app.slug ? ws.colleges.find((x) => x.slug === app.slug) : undefined;
  const name = c?.name ?? app.name;
  const sid = c?.scorecardId ?? matchSchoolId(name, schools, expandAlias(name));
  return sid != null && schools.some((s) => s.id === sid) ? sid : null;
}

/** The major the student applied in at this school, when the shortlist names one. */
function appliedMajors(ws: Workspace, app: TrackedApp): string[] {
  const c = app.slug ? ws.colleges.find((x) => x.slug === app.slug) : undefined;
  return majorKeysOf(c?.major);
}

/** Board targets: switch-to majors, then the majors that count in the ranking. */
export function boardTargets(ws: Workspace): string[] {
  const switchTo = majorKeysOf(ws.profile.switchTo).filter((k) => MAJOR_KEYS.includes(k));
  return switchTo.length ? switchTo : picksFor(ws).majors;
}

function switchRows(s: CareerSchool, targets: string[], direct: string[]): BoardSwitch[] {
  const label = majorLabel;
  return targets.slice(0, MAX_TARGETS_SHOWN).map((k) => {
    const v = s.switch.lv[k];
    if (v === 0) return { major: label(k), level: "0", label: "not offered" };
    if (direct.includes(k)) return { major: label(k), level: "direct", label: "applied directly" };
    if (v == null) return { major: label(k), level: "unchecked", label: SWITCH_LABELS.unchecked };
    return { major: label(k), level: String(v), label: SWITCH_LABELS[String(v)] ?? SWITCH_LABELS.unchecked };
  });
}

function pillarNotes(row: ForgeRow | undefined): { pros: string[]; cons: string[] } {
  if (!row) return { pros: [], cons: [] };
  // Scored on none of the student's majors, its career places say nothing about theirs.
  const places: [string, number | null][] = [...(row.offersNone ? [] : Object.keys(PILLAR_NAMES) as Pillar[]).map((k): [string, number] => [PILLAR_NAMES[k], row.pillars[k]]), ["Campus life", row.parts.campus]];
  const say = (keep: (n: number) => boolean) => places.flatMap(([name, n]) => (n != null && keep(n) ? [`${name}: #${n} of ${LISTED_COUNT}`] : []));
  const cons = say((n) => n > LISTED_COUNT * (1 - EDGE_SHARE));
  return { pros: say((n) => n <= LISTED_COUNT * EDGE_SHARE), cons: row.offersNone ? [...cons, "Doesn't offer the majors you want"] : cons };
}

/** The switching level of the major the career score is for, so both describe the same path. */
function fitSwitch(s: CareerSchool | undefined, major: string | null | undefined, direct: string[]): string | null {
  if (!s || !major) return null;
  if (direct.includes(major)) return "direct";
  const v = s.switch.lv[major];
  return v == null ? null : String(v);
}

/** Offers by fit, a committed one included, then waitlisted, then deferred: the board and the picks share this order. */
const byFit = (x: BoardSchool, y: BoardSchool) =>
  Math.max(1, ORDER[x.standing]) - Math.max(1, ORDER[y.standing]) || (y.fit?.score ?? -1) - (x.fit?.score ?? -1) || (x.average ?? 1e9) - (y.average ?? 1e9);

/** The admitted schools the student's weights put first: what the AI's picks have to be, in order. */
export function pickOrder(board: Pick<DecisionBoardView, "schools">): BoardSchool[] {
  return board.schools.filter((s) => s.pickable).sort(byFit).slice(0, 2);
}

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const PRICE_NAME: Record<FullPrice["kind"], string> = { nonresident: "out-of-state price", resident: "in-state price", private: "full price" };

/**
 * What a year would cost: the aid offer where there is one, else the full price for where the student lives, less
 * the scholarships they saved for this school. Families applying for need-based aid get the average for their
 * income where that is lower; it already includes grants, so scholarships aren't taken off it again.
 */
export function costOf(ws: Workspace, app: TrackedApp): { cost: BoardCost | null; note: string } {
  const offer = app.aidOffer;
  const international = ws.onboarding.listPrefs?.citizenship === "international";
  const research = loadSchoolResearch(app.slug || app.name) ?? loadSchoolResearch(app.name);
  const full = fullPrice(app.name, app.slug, research, ws.profile.residency, international);
  const won = schoolScholarships(ws, app);
  const price = offer?.costOfAttendance ?? full?.amount ?? null;
  const scholarships = price == null ? 0 : takenOff(won, price, full?.tuition ?? null);
  const grants = offer?.grants ?? scholarships;
  const named = offer?.costOfAttendance != null ? "cost of attendance" : full ? PRICE_NAME[full.kind] : "";
  const less = grants > 0 ? `, ${usd(price ?? 0)} ${named} minus ${usd(grants)} in ${offer?.grants != null ? "grants" : "scholarships"}` : ` ${named}`;
  const listed = price == null ? null : Math.max(0, price - grants);
  if (listed != null && offer?.costOfAttendance != null) {
    return { cost: { amount: listed, basis: "offer", label: `${usd(listed)} a year${grants > 0 ? less : ""}, from your aid offer` }, note: "" };
  }
  const facts = studentFacts(ws, app.name, app.slug);
  const average = facts.netPrice && facts.netPrice.basis !== "sticker" ? facts.netPrice : null;
  if (average && offer?.grants == null && (listed == null || average.amount <= listed)) {
    return { cost: { ...average, label: `${average.label} (estimate, not an offer)` }, note: "" };
  }
  if (listed == null) return { cost: null, note: !ws.profile.residency && !international && placeOf(app.name, app.slug)?.isPublic ? "Add your home state to your profile to see this public college’s price." : "No cost data yet. Add your aid offer." };
  return { cost: { amount: listed, basis: "sticker", label: `${usd(listed)} a year${less} (estimate, not an offer)` }, note: "" };
}

/** Advantages that only exist next to the other offers: highest rank, lowest and highest cost. */
function relativeNotes(schools: BoardSchool[]): BoardSchool[] {
  const ranked = schools.filter((s) => s.pickable && s.average != null);
  const costed = schools.filter((s) => s.pickable && s.cost);
  const best = ranked.length > 1 ? Math.min(...ranked.map((s) => s.average!)) : null;
  const cheap = costed.length > 1 ? Math.min(...costed.map((s) => s.cost!.amount)) : null;
  const dear = costed.length > 1 ? Math.max(...costed.map((s) => s.cost!.amount)) : null;
  return schools.map((s) => {
    if (!s.pickable) return s;
    const pros = [...(best != null && s.average === best ? ["Highest ranked of your offers"] : []), ...(cheap != null && cheap !== dear && s.cost?.amount === cheap ? ["Lowest cost of your offers"] : []), ...s.pros];
    const cons = [...(dear != null && cheap !== dear && s.cost?.amount === dear ? ["Highest cost of your offers"] : []), ...s.cons];
    return { ...s, pros, cons };
  });
}

const ORDER: Record<Standing, number> = { committed: 0, admitted: 1, waitlisted: 2, deferred: 3 };

export function decisionBoard(ws: Workspace, careerData: CareerData): DecisionBoardView {
  const apps = boardApps(ws);
  const data = careerData as CareerInput;
  const fingerprint = boardFingerprint(ws);
  const saved = readSavedPicks(ws.decisionBoard);
  const picks = saved && saved.picks.every((p) => apps.some((a) => a.id === p.appId && standingOf(a) && ORDER[standingOf(a)!] < 2)) ? saved : null;
  const weights = readDecisionWeights(ws.decisionWeights);
  const base = {
    picks, stale: !!picks && picks.fingerprint !== fingerprint, fingerprint, weights, defaults: DEFAULT_DECISION_WEIGHTS,
    priorities: PRIORITIES.map((key) => ({ key, label: PRIORITY_LABELS[key], about: PRIORITY_ABOUT[key] })),
  };
  if (!apps.length) return { ...base, schools: [], targets: [] };

  // Places are the List tab's own; what stands out is judged on the majors the student would switch to, if any.
  const ids = new Map(apps.map((a) => [a.id, careerIdOf(ws, a, data.schools)]));
  const list = forgeList(ws);
  const forgeId = new Map(list.mine.map((m) => [m.appId, m.school]));
  const listRow = new Map(list.rows.map((r) => [r.id, r]));
  const targets = boardTargets(ws);
  const judged = new Map(rankFor({ ...list.picks, majors: targets }).map((r) => [r.id, r]));
  const careerById = new Map(data.schools.map((x) => [x.id, x]));

  const schools = apps.map((app): BoardSchool => {
    const standing = standingOf(app)!;
    const career = careerById.get(ids.get(app.id) ?? -1);
    const fid = forgeId.get(app.id) ?? -1;
    const lr = listRow.get(fid);
    const row = judged.get(fid);
    const { pros, cons } = pillarNotes(row);
    // Shows the major this school is scored on too, when it was set just for it.
    const shown = [...new Set([...(row?.major ? [row.major] : []), ...targets])];
    const direct = appliedMajors(ws, app).filter((k) => shown.includes(k));
    const { cost, note } = costOf(ws, app);
    return {
      id: app.id,
      name: app.name,
      logo: schoolLogo(app.collegeId, app.name) ?? null,
      standing,
      pickable: ORDER[standing] < 2,
      position: lr?.rank ?? null,
      average: lr?.rank ?? null,
      rankSummary: lr ? summaryOf(lr).summary : "Not ranked",
      careerCovered: !!lr,
      pros,
      cons,
      switch: career ? switchRows(career, shown, direct) : [],
      cost,
      costNote: note,
      aidOffer: app.aidOffer ?? null,
      awards: schoolAwards(ws, app),
      notes: (app.notes || "").slice(0, 1000),
      decisionNote: app.decisionNote || "",
      fit: null,
    };
  });
  const offers = schools.filter((s) => s.pickable);
  const appById = new Map(apps.map((a) => [a.id, a]));
  const fits = fitScores(offers.map((s) => {
    const row = judged.get(forgeId.get(s.id) ?? -1);
    return priorityScores(row, s.cost?.amount ?? null, fitSwitch(careerById.get(ids.get(s.id) ?? -1), row?.major, appliedMajors(ws, appById.get(s.id)!)));
  }), weights);
  const fitOf = new Map(offers.map((s, i) => [s.id, fits[i]]));
  const ordered = schools.map((s) => ({ ...s, fit: fitOf.get(s.id) ?? null })).sort(byFit);

  return { ...base, schools: relativeNotes(ordered), targets: targets.slice(0, MAX_TARGETS_SHOWN).map(majorLabel) };
}
