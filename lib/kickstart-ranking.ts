/**
 * The Kickstart Ranking: how well a college launches careers (the quality of graduates' first jobs against the same
 * major elsewhere, internships, a job or grad school soon after graduating). Built offline by scripts/build-kickstart.mjs into public/data/kickstart-ranking.json;
 * this module holds its types and lookups for the page, the Ranked list and the copilot tools.
 */

export type KickMeasure = "quality" | "outcome" | "internship" | "launch" | "coop" | "funding";
export type KickFigure = {
  value: number;
  z: number;
  url?: string | null;
  quote?: string | null;
  classYear?: number;
  windowMonths?: number;
  knowledgeRate?: number;
  /** Outcome rate after shrinking toward the average by the share of the class not reporting. */
  adjusted?: number;
  /** No published figure: estimated from the colleges that publish one (their average). */
  estimated?: boolean;
  /** Published, but misses a timing or reporting rule, so it counts for less. */
  partial?: boolean;
};
export type KickSchool = {
  name: string;
  /** Lowercase words found in the names of majors housed in this school. */
  match: string[];
  score: number;
  rank: number;
  range: [number, number];
  measures: Partial<Record<KickMeasure, KickFigure>>;
};
export type KickCollege = Omit<KickSchool, "match"> & {
  key: string;
  state: string | null;
  list: "usn" | "lac";
  listRank: number;
  /** Measures estimated because the college publishes no usable figure. */
  estimated: KickMeasure[];
  /** Measures published but missing a timing or reporting rule. */
  partial: KickMeasure[];
  schools: KickSchool[];
};
export type KickstartData = {
  generated: string;
  version: string;
  weights: Partial<Record<KickMeasure, number>>;
  used: KickMeasure[];
  /** Measures shown on each college with their sources but not scored (co-op and funded internships). */
  shown?: KickMeasure[];
  coverage: Record<KickMeasure, number>;
  /** Colleges that publish a usable outcome or internship rate. */
  reporters: number;
  colleges: KickCollege[];
  unranked: { key: string; name: string; reason: string }[];
};

export const KICK_LABELS: Record<KickMeasure, [string, string]> = {
  quality: ["Job quality", "Federal data: what graduates earn 1 and 4 years out compared with graduates of the same major nationally, averaged over the college's majors. It shows how good the first jobs are without rewarding a college for its mix of majors."],
  outcome: ["Career outcomes", "Share of the class employed, in grad school or in service about 6 months after graduating, from the college's first-destination report."],
  internship: ["Internships", "Share of graduates who did at least one internship, co-op or practicum."],
  launch: ["Working or in school", "Federal data: share of federally aided graduates working or in school one and three years after finishing (the average of the two)."],
  coop: ["Co-op or required internship", "Whether the college runs a formal co-op or requires an internship (all students = full credit, some schools or an optional co-op = half)."],
  funding: ["Funded internships", "Whether the college pays for unpaid or low-paid summer internships (guaranteed = full credit, competitive fund = half)."],
};

/** Lowercased, accents and punctuation gone, "the"/"&"/"--" normalized. */
export function normKick(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").replace(/\b(the|at)\b/g, " ").replace(/\s+/g, " ").trim();
}

/** A college by name (exact after normalizing, else the only college whose name contains the query). */
export function findKickstart(data: KickstartData, name: string): KickCollege | null {
  const q = normKick(name);
  if (!q) return null;
  const exact = data.colleges.find((c) => normKick(c.name) === q);
  if (exact) return exact;
  const hits = data.colleges.filter((c) => normKick(c.name).includes(q));
  return hits.length === 1 ? hits[0] : null;
}

/** The sub-school whose match words appear in one of the majors, else null. */
export function subSchoolFor(college: KickCollege, majors: string[]): KickSchool | null {
  const m = majors.map((x) => x.toLowerCase());
  return college.schools.find((s) => s.match.some((w) => m.some((x) => x.includes(w)))) ?? null;
}
