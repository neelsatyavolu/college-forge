/**
 * Dual enrollment: college courses a student takes while still in high school (a community college
 * like Foothill or De Anza, or a university). They live on profile.coursework.dualEnrollment, apart
 * from the high school GPA, because colleges read them from a separate college transcript.
 */

export type DualCourse = {
  /** Course code and title as the college transcript prints it, e.g. "MATH 1A Calculus". */
  course: string;
  /** The college that gave the grade, e.g. "Foothill College". */
  college: string;
  /** e.g. "Fall 2025"; quarter or semester as printed. */
  term?: string;
  /** Letter grade as printed ("A", "B+", "P"); missing while the course is in progress. */
  grade?: string;
  /** Units as printed (quarter or semester units). */
  units?: string;
};

export const MAX_DUAL_COURSES = 40;

/** Grade points colleges use when they recompute GPAs; A+ counts as 4.0. */
const POINTS: Record<string, number> = {
  "A+": 4, A: 4, "A-": 3.7, "B+": 3.3, B: 3, "B-": 2.7, "C+": 2.3, C: 2, "C-": 1.7, "D+": 1.3, D: 1, "D-": 0.7, F: 0,
};

/** Unit-weighted GPA of the letter-graded courses (pass/no pass and in-progress left out), or null. */
export function collegeGpa(list: DualCourse[]): string | null {
  let points = 0;
  let units = 0;
  for (const c of list) {
    const p = POINTS[(c.grade || "").trim().toUpperCase()];
    const u = Number.parseFloat(c.units || "");
    if (p === undefined || !Number.isFinite(u) || u <= 0) continue;
    points += p * u;
    units += u;
  }
  return units > 0 ? (points / units).toFixed(2) : null;
}

function courseText(c: DualCourse): string {
  const bits = [c.term, c.grade || "in progress", c.units ? `${c.units} units` : ""].filter(Boolean);
  return `${c.course} (${bits.join(", ")})`;
}

/** One line for AI prompts: count, colleges, units, college GPA and every course. Empty when none. */
export function dualEnrollmentLine(list: DualCourse[] | undefined): string {
  if (!list || !list.length) return "";
  const colleges = [...new Set(list.map((c) => c.college.trim()).filter(Boolean))];
  const units = list.reduce((n, c) => n + (Number.parseFloat(c.units || "") || 0), 0);
  const gpa = collegeGpa(list);
  const head = [
    `${list.length} college course${list.length === 1 ? "" : "s"} at ${colleges.join(", ")}`,
    units ? `${Math.round(units * 10) / 10} units` : "",
    gpa ? `college GPA ${gpa}` : "",
  ].filter(Boolean).join("; ");
  return `${head}: ${list.map(courseText).join("; ")}`;
}

/** How the copilot and the onboarding interview treat dual enrollment. */
export const DUAL_ENROLLMENT_RULES = `Dual enrollment (college courses taken during high school, e.g. at Foothill, De Anza or another community college):
- Ask about it whenever grades or course rigor come up: many students forget it counts. When they take or took college classes, offer an upload of the college transcript (or an unofficial one from the college's student portal) and save every course with set_coursework dualEnrollment: course code and title, college, term, grade as printed ("P" for pass, no grade while in progress) and units as printed (Foothill and De Anza use quarter units). The list you pass replaces the saved one, so include the courses already saved.
- Keep college grades out of gpaUnweighted, gpaRecent and gpaByYear unless the high school transcript itself lists the course. Forge shows a separate college GPA from the saved courses.
- A student who took college classes while in high school still applies as a first-year (freshman) applicant, not a transfer, at nearly every college; check a school's own rule before saying otherwise. They usually must list the courses on the application (Common App's college courses section, the UC application's coursework) and send the college transcript when a school asks.
- Count college courses as top rigor, alongside AP and IB, especially in the intended major; weigh them when judging rigor, suggesting majors, estimating chances and building the list. For the UCs, UC-transferable college courses of 3 or more semester (4 or more quarter) units in a-g subjects earn the honors point in the UC GPA. Credit transfer differs by college (CA publics accept most transferable community-college units; many private colleges limit or refuse credit for courses that also counted toward high school graduation), so check a school's policy before promising credit.
- Low college grades stay on a permanent college record; say so plainly when it matters, without alarm.`;
