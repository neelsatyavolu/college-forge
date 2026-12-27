/**
 * College Scorecard figures exactly as the U.S. Department of Education publishes them, for agents to reason from
 * and for the Pay list: every four-year public and nonprofit college and every bachelor's major. Nothing here is
 * estimated or adjusted; null means the government withholds the figure (too few graduates).
 * public/data/federal-outcomes.json is written by scripts/forge-ranking/build.py.
 */
import federalJson from "../public/data/federal-outcomes.json";
import rankListModule from "../public/hub/rank-list.js";
import { majorKeysOf } from "./career-ranking";
import { expandAlias } from "./college-aliases";
import { FORGE } from "./forge-list";

type Num = number | null;
type Program = [cip: string, ...figures: Num[]];
type FedSchool = {
  id: number; name: string; city: string; state: string; control: "public" | "private";
  undergrads: Num; admit: Num; grad: Num; pay: Num[]; cost: [resident: Num, nonresident: Num, residentTuition: Num, nonresidentTuition: Num]; tenYears: Num[]; programs: Program[];
};
type Federal = {
  release: Record<string, { url: string; release: string }>;
  columns: string[];
  majors: Record<string, { name: string; mdn: Num[]; p25: Num[]; p75: Num[] }>;
  schools: FedSchool[];
};
const FED = federalJson as unknown as Federal;
const COL = Object.fromEntries(FED.columns.map((c, i) => [c, i]));
const RL = rankListModule as unknown as { matchSchool: <T extends { name: string; full: string }>(name: string, schools: T[]) => T | null };
const NAMED = FED.schools.map((s) => ({ id: s.id, name: s.name, full: s.name }));
const BY_ID = new Map(FED.schools.map((s) => [s.id, s]));
// The ranking's names ("University of California, Berkeley") read better and match more than the federal ones.
const DISPLAY = new Map(FORGE.schools.map((s) => [s.id, s.name]));
const RANKED = FORGE.schools.map((s) => ({ id: s.id, name: s.name, full: s.name.replace("--", "-") }));
const nameOf = (s: FedSchool) => DISPLAY.get(s.id) ?? s.name;
/**
 * The Pay list by major uses pay 4 years after graduating, which the most colleges publish. Overall it uses year 5:
 * the school-wide year-4 figure counts some graduate students by mistake (see MIXED_YEAR in scorecard.py).
 */
const OVERALL_YEAR = 2;
const PAY_COLUMN = COL.earn_mdn_4yr;
const COUNT_COLUMN = COL.earn_count_wne_4yr;
const MAX_SCHOOLS = 20;
const MAX_TOP = 100;
const MAX_PROGRAMS = 40;

export const PAY_NOTE = "Median pay 4 years after graduating (classes of 2018 and 2019, measured in 2022-23, in 2024 dollars), for graduates who had federal grants or loans and aren't in school. As published: not adjusted for major mix, cost of living or anything else.";

export const PAY_OVERALL_NOTE = "Median pay 5 years after graduating, for everyone who finished a degree there as an undergraduate, had federal grants or loans and isn't in school. As published: not adjusted for major mix, cost of living or anything else.";

/** Added when the list is for one major, which can be several federal programs. */
export const PAY_MAJOR_NOTE = "A major made of several federal programs shows the average of their published medians, weighted by graduates. “Some withheld” means part of the major has no published figure at that college.";

export function federalSchool(name: string): FedSchool | null {
  const alias = expandAlias(name);
  for (const n of [name, alias]) {
    if (!n) continue;
    const id = (RL.matchSchool(n, RANKED) ?? RL.matchSchool(n, NAMED))?.id;
    if (id != null && BY_ID.has(id)) return BY_ID.get(id)!;
  }
  return null;
}

const INFO_COLLEGES = new Set(FORGE.meta.infoColleges);
const GENERAL_COMPUTING = "1101";

/**
 * CIP codes for a major given as a ranking key ("cs"), a CIP code ("11.07", "1107") or words ("finance"). With a
 * college's id, its general computing degree counts where it belongs there: information science or computer science.
 * A CIP code or a program title always means just that program.
 */
export function cipsFor(major: string, id?: number): string[] {
  const t = major.trim().toLowerCase();
  const inGroups = (keys: string[]) => {
    const cips = FORGE.meta.majors.filter((m) => keys.includes(m.key)).flatMap((m) => m.cip);
    if (id == null || !INFO_COLLEGES.has(id)) return cips;
    return [...cips.filter((c) => c !== GENERAL_COMPUTING), ...(keys.includes("it") ? [GENERAL_COMPUTING] : [])];
  };
  const group = FORGE.meta.majors.find((m) => m.key === t || m.label.toLowerCase() === t || m.short.toLowerCase() === t);
  if (group) return inGroups([group.key]);
  const code = t.replace(".", "");
  if (/^\d{4}$/.test(code)) return FED.majors[code] ? [code] : [];
  const exact = Object.keys(FED.majors).filter((c) => FED.majors[c].name.toLowerCase() === t);
  if (exact.length) return exact;
  const keys = majorKeysOf(t);
  // Before parts of titles: "informatics" alone would only find medical informatics and bioinformatics.
  if (keys.join() === "it" && /^(informatics|information sciences?)$/.test(t)) return inGroups(keys);
  const titled = t.length < 3 ? [] : Object.entries(FED.majors).filter(([, m]) => m.name.toLowerCase().includes(t)).map(([c]) => c);
  return titled.length ? titled : inGroups(keys);
}

export type PayRow = { rank: number; id: number; name: string; city: string; state: string; pay: number; graduates: number | null; partial?: true };

/** Colleges by published pay alone, overall or in one major group. Equal pay shares a rank. */
export function payRanking(major?: string | null): PayRow[] {
  const group = major ? FORGE.meta.majors.find((m) => m.key === major) : null;
  if (major && !group) return [];
  const rows = FED.schools.flatMap((s): Omit<PayRow, "rank">[] => {
    const base = { id: s.id, name: nameOf(s), city: s.city, state: s.state };
    if (!group) return s.pay[OVERALL_YEAR] ? [{ ...base, pay: s.pay[OVERALL_YEAR]!, graduates: null }] : [];
    const cips = new Set(cipsFor(group.key, s.id));
    // Several federal programs make up a major: their published medians, averaged by graduates measured.
    const got = s.programs.filter((p) => cips.has(p[0]) && p[PAY_COLUMN] && p[COUNT_COLUMN]);
    const n = got.reduce((t, p) => t + (p[COUNT_COLUMN] as number), 0);
    const partial = s.programs.some((p) => cips.has(p[0]) && !p[PAY_COLUMN] && (p[COL.grads] ?? 0)) ? { partial: true as const } : {};
    return n ? [{ ...base, ...partial, pay: Math.round(got.reduce((t, p) => t + (p[PAY_COLUMN] as number) * (p[COUNT_COLUMN] as number), 0) / n), graduates: n }] : [];
  }).sort((a, b) => b.pay - a.pay || a.name.localeCompare(b.name));
  let rank = 0;
  return rows.map((r, i) => { if (!i || rows[i - 1].pay !== r.pay) rank = i + 1; return { rank, ...r }; });
}

const years = (p: Program, field: string, ys: string[]) => Object.fromEntries(ys.map((y) => [`year_${y}`, p[COL[`${field}_${y}yr`]] ?? null]));
const PAY_YEARS = ["1", "4", "5", "7"];
const JOB_YEARS = ["1", "5"];
const byYear = (v: Num[]) => Object.fromEntries(PAY_YEARS.map((y, i) => [`year_${y}`, v[i] ?? null]));

function programView(p: Program) {
  const m = FED.majors[p[0]];
  return {
    cip: `${p[0].slice(0, 2)}.${p[0].slice(2)}`, major: m?.name ?? p[0], degrees_a_year: p[COL.grads],
    median_pay: years(p, "earn_mdn", PAY_YEARS), graduates_measured: years(p, "earn_count_wne", PAY_YEARS),
    not_working: years(p, "earn_count_nwne", JOB_YEARS), earning_more_than_a_high_school_graduate: years(p, "earn_gt_threshold", JOB_YEARS),
    working_in_the_colleges_state: years(p, "earn_in_state", JOB_YEARS),
    national_median_pay: m ? byYear(m.mdn) : null, national_top_quarter_pay: m ? byYear(m.p75) : null,
  };
}

const strings = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && !!s.trim()).slice(0, max) : []);

/** What the middle half of a college's former students earn 10 years after starting, or null when withheld. */
export function federalRange(id: number): { p25: number; p75: number } | null {
  const [p25, , p75] = BY_ID.get(id)?.tenYears ?? [];
  return typeof p25 === "number" && typeof p75 === "number" ? { p25, p75 } : null;
}

export const FEDERAL_DESCRIPTION =
  "The federal government's own figures on what graduates earn and whether they work (College Scorecard, newest release), as published, for every four-year public and nonprofit U.S. college and bachelor's major, not just ranked ones. Use it to check or go beyond Forge's ranking and reason from the raw numbers. Pass schools (names) for each one's admit and graduation rates, school-wide pay and its programs; add majors to see only those programs. Pass majors without schools for the colleges that pay most in each. Majors can be ranking keys (econ, business, cs), a CIP code (11.07) or words from a program title (finance). null means the government withholds the figure because too few graduates are behind it, not that it is low.";

/** get_federal_data's answer. */
export function federalResult(a: { schools?: unknown; majors?: unknown; top?: unknown }) {
  const names = strings(a.schools, MAX_SCHOOLS);
  const majors = strings(a.majors, 10);
  const top = Math.min(MAX_TOP, Math.max(1, Number.isInteger(a.top) ? (a.top as number) : 25));
  const about = {
    source: "U.S. Department of Education, College Scorecard", releases: Object.fromEntries(Object.entries(FED.release).map(([k, v]) => [k, v.release])),
    how_to_read: "Pay is the median in 2024 dollars, measured in 2022-23, 1, 4, 5 and 7 years after graduating (classes of 2021-22, 2018-19, 2017-18 and 2015-16), for graduates who had federal grants or loans. Counts are people. null = withheld for privacy.",
  };
  const unknown = majors.filter((m) => !cipsFor(m).length);
  const note = unknown.length ? { unknown_majors: unknown } : {};
  if (names.length) {
    return {
      ...about, ...note,
      schools: names.map((n) => {
        const s = federalSchool(n);
        if (!s) return { school: n, found: false };
        const cips = new Set(majors.flatMap((m) => cipsFor(m, s.id)));
        const programs = s.programs.filter((p) => !majors.length || cips.has(p[0])).sort((x, y) => Number(y[COL.grads] ?? 0) - Number(x[COL.grads] ?? 0));
        return {
          school: nameOf(s), found: true, scorecard_id: s.id, city: s.city, state: s.state, control: s.control, undergraduates: s.undergrads,
          full_price_a_year_before_aid: { in_state: s.cost[0] ?? null, out_of_state: s.cost[1] ?? null }, admit_rate: s.admit, graduation_rate: s.grad, school_wide_median_pay: { ...byYear(s.pay), note: "The government says year_4 counts some graduate students by mistake (its erratum of October 15, 2026); compare undergraduates on the other years. Program figures are unaffected." },
          pay_10_years_after_starting: { lower_quarter: s.tenYears[0], median: s.tenYears[1], top_quarter: s.tenYears[2], note: "Everyone who enrolled, including people who didn't finish." },
          programs: programs.slice(0, MAX_PROGRAMS).map(programView),
          ...(programs.length > MAX_PROGRAMS && { more_programs: programs.length - MAX_PROGRAMS }),
        };
      }),
    };
  }
  if (!majors.length) return { ...about, ranked_by: PAY_OVERALL_NOTE, overall: payRanking().slice(0, top) };
  return {
    ...about, ...note, ranked_by: PAY_NOTE,
    majors: majors.filter((m) => !unknown.includes(m)).map((m) => {
      const cips = cipsFor(m);
      const infoCips = cipsFor(m, FORGE.meta.infoColleges[0]);
      return {
        major: m,
        programs: cips.filter((c) => FED.majors[c]).slice(0, MAX_PROGRAMS).map((c) => ({ cip: `${c.slice(0, 2)}.${c.slice(2)}`, name: FED.majors[c].name, national_median_pay: byYear(FED.majors[c].mdn) })),
        top: FED.schools.flatMap((s) => s.programs.filter((p) => (INFO_COLLEGES.has(s.id) ? infoCips : cips).includes(p[0]) && p[PAY_COLUMN]).map((p) => ({ school: nameOf(s), program: FED.majors[p[0]]?.name ?? p[0], pay_year_4: p[PAY_COLUMN] as number, graduates_measured: p[COUNT_COLUMN] })))
          .sort((x, y) => y.pay_year_4 - x.pay_year_4).slice(0, top),
      };
    }),
  };
}
