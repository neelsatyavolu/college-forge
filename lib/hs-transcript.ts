/**
 * The high school transcript: every class with its year, level and grade, on profile.coursework.transcript.
 * The honors/AP/senior lists stay as course names; this is the graded record colleges read. Forge works out an
 * unweighted 4.0 GPA from the letter or 100-point grades here, the same way colleges recalculate.
 */

export const HS_YEARS = ["9", "10", "11", "12"] as const;
export type HsYear = (typeof HS_YEARS)[number];
export const HS_LEVELS = ["regular", "honors", "ap", "ib", "college"] as const;
export type HsLevel = (typeof HS_LEVELS)[number];

export type HsCourse = {
  /** Course title as the transcript prints it, e.g. "AP Calculus BC". */
  course: string;
  /** School year the class was taken: "9" to "12". */
  year: HsYear;
  /** e.g. "Fall", "Semester 1", "Full year". */
  term?: string;
  level?: HsLevel;
  /** Grade as printed ("A-", "93", "P"); missing while the class is in progress. */
  grade?: string;
};

export const MAX_HS_COURSES = 80;

/**
 * How the high school counts plus and minus in its own GPA. "plus_minus" (the default): A- = 3.7, B+ = 3.3, the
 * way most colleges recalculate. "letter_only": a whole letter whatever the sign (A- = 4.0, C- = 2.0), as many
 * high schools and the UC GPA count it. Saved as profile.coursework.gpaMethod.
 */
export const GPA_METHODS = ["plus_minus", "letter_only"] as const;
export type GpaMethod = (typeof GPA_METHODS)[number];

const LETTER: Record<string, number> = {
  "A+": 4, A: 4, "A-": 3.7, "B+": 3.3, B: 3, "B-": 2.7, "C+": 2.3, C: 2, "C-": 1.7, "D+": 1.3, D: 1, "D-": 0.7, F: 0,
};

/** Whole-letter points, for letter_only: the sign is ignored. */
const WHOLE: Record<string, number> = { A: 4, B: 3, C: 2, D: 1, F: 0 };

/**
 * 4.0 points for one grade: letters as colleges count them (A+ = 4.0), 100-point grades by lib/gpa-scale.ts's
 * table; with letter_only, a whole letter (A- = 4.0; 90-100 = 4.0, 80-89 = 3.0...). Null for P, in progress or unreadable.
 */
export function gradePoints(grade: string | undefined, method: GpaMethod = "plus_minus"): number | null {
  const g = (grade || "").trim().toUpperCase();
  if (method === "letter_only" && g in LETTER) return WHOLE[g[0]];
  if (g in LETTER) return LETTER[g];
  if (!/^\d{1,3}(\.\d+)?$/.test(g)) return null;
  const n = Number(g);
  if (n > 100) return null;
  if (method === "letter_only") return n >= 90 ? 4 : n >= 80 ? 3 : n >= 70 ? 2 : n >= 65 ? 1 : 0;
  if (n >= 93) return 4;
  if (n >= 90) return 3.7;
  if (n >= 87) return 3.3;
  if (n >= 83) return 3;
  if (n >= 80) return 2.7;
  if (n >= 77) return 2.3;
  if (n >= 73) return 2;
  if (n >= 70) return 1.7;
  if (n >= 65) return 1;
  return 0;
}

function average(list: HsCourse[], method: GpaMethod): string | null {
  const points = list.map((c) => gradePoints(c.grade, method)).filter((p): p is number => p !== null);
  return points.length ? (points.reduce((a, b) => a + b, 0) / points.length).toFixed(2) : null;
}

/** Unweighted 4.0 GPA over every graded class, each class counted once; null without graded classes. */
export function transcriptGpa(list: HsCourse[] | undefined, method: GpaMethod = "plus_minus"): string | null {
  return average(list || [], method);
}

/** The same GPA for each school year that has graded classes. */
export function transcriptGpaByYear(list: HsCourse[] | undefined, method: GpaMethod = "plus_minus"): Partial<Record<HsYear, string>> {
  const out: Partial<Record<HsYear, string>> = {};
  for (const y of HS_YEARS) {
    const gpa = average((list || []).filter((c) => c.year === y), method);
    if (gpa) out[y] = gpa;
  }
  return out;
}

const LEVEL_LABEL: Record<HsLevel, string> = { regular: "regular", honors: "honors", ap: "AP", ib: "IB", college: "college" };

function courseText(c: HsCourse): string {
  const bits = [c.level && c.level !== "regular" ? LEVEL_LABEL[c.level] : "", c.term, c.grade || "in progress"].filter(Boolean);
  return `${c.course} (${bits.join(", ")})`;
}

/** One line for AI prompts: class count, rigor counts, transcript GPA by year, then every class by year. Empty when none. */
export function transcriptLine(list: HsCourse[] | undefined, method: GpaMethod = "plus_minus"): string {
  if (!list || !list.length) return "";
  const counts = HS_LEVELS.filter((l) => l !== "regular")
    .map((l) => [l, list.filter((c) => c.level === l).length] as const)
    .filter(([, n]) => n > 0)
    .map(([l, n]) => `${n} ${LEVEL_LABEL[l]}`);
  const gpa = transcriptGpa(list, method);
  const byYear = transcriptGpaByYear(list, method);
  const head = [
    `${list.length} class${list.length === 1 ? "" : "es"}`,
    counts.length ? counts.join(", ") : "",
    gpa ? `unweighted GPA from these grades ${gpa} (${method === "letter_only" ? "whole letters, plus and minus ignored, as the school counts" : "plus and minus counted"})` : "",
    Object.keys(byYear).length ? `by year ${HS_YEARS.filter((y) => byYear[y]).map((y) => `${y}th ${byYear[y]}`).join(", ")}` : "",
  ].filter(Boolean).join("; ");
  const years = HS_YEARS.map((y) => [y, list.filter((c) => c.year === y)] as const).filter(([, cs]) => cs.length)
    .map(([y, cs]) => `${y}th: ${cs.map(courseText).join("; ")}`);
  return `${head}. ${years.join(" | ")}`;
}

/** How the copilot and the onboarding interview treat the transcript. */
export const TRANSCRIPT_RULES = `High school transcript (every class with its grade, shown on the Profile page under Transcript):
- When the student uploads a high school transcript or lists their classes, save every class with set_coursework transcript: course title as printed, year ("9" to "12"), term when the transcript splits the year ("Fall", "Semester 1"), level (regular, honors, ap, ib, or college for a dual-enrollment class the high school transcript lists) and the grade as printed (leave it out while a class is in progress). One row per class per term. The list you pass replaces the saved one, so include the classes already saved.
- Save the AP, honors and planned senior-year names in their own coursework lists too, and each year's unweighted GPA as gpaByYear, as before.
- Forge counts plus and minus in the transcript GPA (A- = 3.7) unless gpaMethod says the school doesn't. When the school's official GPA ignores plus and minus (A- = 4.0, C- = 2.0; the UC GPA does too), save set_coursework gpaMethod "letter_only". To tell, recompute the official unweighted GPA from the saved grades both ways: when exactly one matches, save it; when both or neither match (credit weighting, missing semesters), keep the saved method and ask the student how their school counts plus and minus.
- Read the transcript when judging rigor, the grade trend, readiness for the intended major and chances: name the actual classes and grades (a B in AP Chemistry in 11th grade, four years of math through Calculus BC), not just the GPA. Forge works out an unweighted GPA from the saved grades; when no unweighted GPA is saved, chance estimates use that one.`;

/**
 * The transcript's part of profileFingerprint (lib/admission-odds.ts): every class as saved, so a new class, a
 * changed level or a changed grade marks estimates stale. public/hub/Shortlist.jsx and the iOS app repeat it.
 */
export function transcriptFingerprint(list: HsCourse[], method?: GpaMethod): string {
  // letter_only only, so transcripts saved before the method existed keep their hash.
  return `hs:${list.map((c) => [c.course, c.year, c.level || "", c.term || "", c.grade || ""].join("|")).join(";")}${method === "letter_only" ? ":letter_only" : ""}`;
}
