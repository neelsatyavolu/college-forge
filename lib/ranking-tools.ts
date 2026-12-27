/**
 * Copilot and MCP tools for the rankings: the Forge ranking (the List tab), the majors it counts, the published
 * lists and the federal data behind it. They read the same code the pages do, so answers match what the student sees.
 */
import officialData from "../public/data/official-rankings.json";
import rankListModule from "../public/hub/rank-list.js";
import { majorKeysOf } from "./career-ranking";
import { mergeSettings, readCareerSettings, type CareerSettings } from "./career-settings";
import type { ToolSpec } from "./chat-types";
import { FEDERAL_DESCRIPTION, federalResult, federalSchool, PAY_MAJOR_NOTE, PAY_NOTE, PAY_OVERALL_NOTE, payRanking } from "./federal-data";
import { FORGE, forgeList, forgeSchoolId, LISTED_COUNT, MAJOR_KEYS, majorLabel, picksFor, rankFor, type ForgePicks, type ForgeRowView } from "./forge-list";
import { CAREER_WEIGHTS, WEIGHTS } from "./forge-ranking";
import type { Workspace } from "./store";

type Entry = { rank: number; name: string; state?: string };
type Official = {
  editions: Record<string, string>;
  lists: Record<string, Entry[]>;
  extra: { schools?: { name: string; usn?: number; lac?: number; forbes?: number; niche?: number }[] };
};
const OFFICIAL = officialData as unknown as Official;
const RL = rankListModule as unknown as { matchSchool: (name: string, schools: { name: string; full: string }[]) => { name: string } | null };

const LISTS: Record<string, string> = {
  usn: "U.S. News National Universities",
  lac: "U.S. News National Liberal Arts Colleges",
  forbes: "Forbes America's Top Colleges",
  niche: "Niche Best Colleges",
  wsj: "WSJ/College Pulse Best Colleges",
  prPublic: "Princeton Review Best Value (public)",
  prPrivate: "Princeton Review Best Value (private)",
  pay: "Pay: federal median pay after graduating, overall (year 5) or in one major (year 4)",
};
export const RANKING_LISTS = Object.keys(LISTS);

export const RANKED_LIST_DESCRIPTION =
  `The List tab: Forge's own ranking of ${LISTED_COUNT} colleges (U.S. News national top 100, Forbes top 150 and Bentley), ${WEIGHTS.career}% career (pay ${CAREER_WEIGHTS.pay}, getting a job ${CAREER_WEIGHTS.job}, getting rich ${CAREER_WEIGHTS.rich}, pay growth ${CAREER_WEIGHTS.growth}), ${WEIGHTS.campus}% campus life and ${WEIGHTS.published}% U.S. News and Forbes. Each college is scored on its best major among the ones the student picked. Returns the student's applications in that order; top adds the ranking's first schools, schools looks up any by name, and majors tries other majors without saving them. It measures outcomes, not admission chances. Use it when the student asks about their ranked list, the order of their schools, or why one sits above another.`;
export const RANKING_MAJORS_DESCRIPTION =
  `Sets which majors the Forge ranking (List tab) counts. majors applies to every school; schools sets them for single schools instead, for colleges where switching majors is limited (say the student applied to economics somewhere that closes computer science to transfers). An empty majors list counts no major in particular; an empty list for a school puts it back on the shared majors. Keys: ${MAJOR_KEYS.join(", ")}. This changes the ranking only, not the major the student applies to (set_school_majors). Check a college's switching rules before limiting it, and only change these when the student asks or agrees.`;
export const OFFICIAL_DESCRIPTION =
  "The Official rankings tab. Pass schools (names) to get each one's rank on every published list and its place by pay, or list (usn, lac, forbes, niche, wsj, prPublic, prPrivate, pay) and top (1-100, default 25) for that list's first schools. The pay list takes major (a ranking key such as cs) to rank by pay in that major. Forge's own ranking is get_ranked_list.";

const names = { type: "array", items: { type: "string" }, maxItems: 20 };
const majorKeys = { type: "array", items: { type: "string", enum: MAJOR_KEYS }, maxItems: MAJOR_KEYS.length };

export const RANKING_TOOL_SPECS: ToolSpec[] = [
  {
    name: "get_ranked_list", description: RANKED_LIST_DESCRIPTION,
    parameters: { type: "object", properties: { top: { type: "integer", minimum: 1, maximum: LISTED_COUNT }, schools: names, majors: majorKeys }, additionalProperties: false },
  },
  {
    name: "set_ranking_majors", description: RANKING_MAJORS_DESCRIPTION,
    parameters: {
      type: "object",
      properties: {
        majors: majorKeys,
        schools: { type: "array", maxItems: 60, items: { type: "object", properties: { school: { type: "string" }, majors: majorKeys }, required: ["school", "majors"], additionalProperties: false } },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_official_rankings", description: OFFICIAL_DESCRIPTION,
    parameters: {
      type: "object",
      properties: { schools: names, list: { type: "string", enum: RANKING_LISTS }, major: { type: "string", enum: MAJOR_KEYS }, top: { type: "integer", minimum: 1, maximum: 100 } },
      additionalProperties: false,
    },
  },
  {
    name: "get_federal_data", description: FEDERAL_DESCRIPTION,
    parameters: {
      type: "object",
      properties: { schools: names, majors: { type: "array", items: { type: "string" }, maxItems: 10 }, top: { type: "integer", minimum: 1, maximum: 100 } },
      additionalProperties: false,
    },
  },
];

const asSchools = (rows: { name: string }[]) => rows.map((r) => ({ ...r, full: r.name }));

/** One school's rank on every official list it appears on. */
export function officialRanksOf(name: string): { school: string; ranks: Record<string, number> } | null {
  const ranks: Record<string, number> = {};
  let school: string | null = null;
  const merged = OFFICIAL.extra.schools ?? [];
  const hit = RL.matchSchool(name, asSchools(merged)) as (typeof merged)[number] | null;
  if (hit) {
    school = hit.name;
    for (const k of ["usn", "lac", "forbes", "niche"] as const) if (hit[k]) ranks[k] = hit[k]!;
  }
  for (const [key, entries] of Object.entries(OFFICIAL.lists)) {
    if (ranks[key] || !LISTS[key]) continue;
    const e = RL.matchSchool(name, asSchools(entries)) as (Entry & { full: string }) | null;
    if (e) { ranks[key] = e.rank; school ??= e.name; }
  }
  return school ? { school, ranks } : null;
}

const strings = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, max) : []);

/** Major keys from keys or names ("Computer Science"), and the ones that fit nothing. */
function toKeys(v: unknown): { keys: string[]; unknown: string[] } {
  const out = strings(v, 40).map((m) => {
    const t = m.trim().toLowerCase();
    const exact = FORGE.meta.majors.find((x) => x.key === t || x.label.toLowerCase() === t || x.short.toLowerCase() === t);
    return { m, keys: exact ? [exact.key] : majorKeysOf(m).filter((k) => MAJOR_KEYS.includes(k)) };
  });
  return { keys: [...new Set(out.flatMap((o) => o.keys))], unknown: out.filter((o) => !o.keys.length).map((o) => o.m) };
}

const YEARS = ["year_1", "year_4", "year_5", "year_7"];
function rowFor(r: ForgeRowView) {
  return {
    rank: r.rank, school: r.name, ...(r.listed ? {} : { outside_the_ranking: "the place it would take" }), likely_range: r.range, score: r.score,
    scored_on: r.major ? majorLabel(r.major) : "all its majors, each against the same major elsewhere",
    ...(r.also.length && { career_place_on_other_picked_majors: Object.fromEntries(r.also.map((o) => [o.major, o.career])) }), majors_offered: r.offers,
    ...(r.offersNone && { note: "Offers none of the majors that count, so it is listed after the schools that do." }),
    ...(r.ownMajors && { majors_set_for_this_school: r.ownMajors }),
    place_in_each_part: { career: r.parts.career, campus_life: r.parts.campus, us_news_and_forbes: r.parts.published, pay: r.pillars.pay, getting_a_job: r.pillars.job, getting_rich: r.pillars.rich, pay_growth: r.pillars.growth },
    median_pay: Object.fromEntries(YEARS.map((y, i) => [y, r.pay[i]])), estimated_years: r.est.map((i) => YEARS[i]), top_quarter_pay_year_7_estimate: r.top,
    working_share: { year_1: r.work[0], year_5: r.work[1] }, out_earning_high_school_graduates: { year_1: r.above[0], year_5: r.above[1] },
    ...(r.workEst && { working_and_out_earning_shares_are_estimates: true }), ...(r.parts.campus == null && { campus_grades: "none on file; that part is estimated from the others" }),
    reached_top_1_percent: r.top1, us_news: r.usn, us_news_liberal_arts: r.lac, forbes: r.forbes, niche_grades: r.niche,
  };
}

/** get_ranked_list's answer for this workspace (also the MCP server's). */
export function rankedListResult(ws: Workspace, a: { top?: unknown; schools?: unknown; majors?: unknown } = {}) {
  const tried = Array.isArray(a.majors) ? toKeys(a.majors) : null;
  const saved = picksFor(ws);
  const picks: ForgePicks = tried ? { ...saved, majors: tried.keys, source: "picked" } : saved;
  const view = forgeList(ws, picks);
  const byId = new Map(view.rows.map((r) => [r.id, r]));
  const asked = strings(a.schools, 20);
  // A looked-up school that is neither ranked nor applied to isn't in the view; ask for it as if it were.
  const extra = asked.length ? forgeList({ ...ws, tracker: { ...ws.tracker, apps: asked.map((name, i) => ({ ...(ws.tracker.apps[0] ?? {}), id: `q${i}`, name, slug: undefined, status: "planning", round: "RD" })) as Workspace["tracker"]["apps"] } }, picks) : null;
  const found = new Map(extra?.rows.map((r) => [r.id, r]));
  const top = Number.isInteger(a.top) ? Math.min(LISTED_COUNT, Math.max(1, a.top as number)) : 0;
  return {
    how: `Forge's ranking of ${LISTED_COUNT} colleges. A lower rank is better; likely_range is where the school lands in 90% of rankings once the error in its estimates counts, for the major it is scored on (not the choice of weights or majors, and not tested against real outcomes), so schools whose ranges overlap a lot are close to tied. Not an admission-chance order. Method: /rankings/methodology.`,
    majors_that_count: { majors: picks.majors.map((k) => ({ key: k, name: majorLabel(k) })), from: tried ? "tried for this answer only, not saved" : picks.source === "picked" ? "picked by the student" : picks.source === "intended" ? "the student's intended major" : "none picked" },
    ...(tried?.unknown.length && { unknown_majors: tried.unknown }),
    applications: view.mine.map((m) => {
      const r = m.school == null ? undefined : byId.get(m.school);
      return r ? { application: m.name, outcome: m.outcome, ...rowFor(r) } : { application: m.name, outcome: m.outcome, rank: null, note: "Forge has no ranking data for this school." };
    }),
    ...(asked.length && { schools: asked.map((name) => { const r = found.get(forgeSchoolId(name) ?? -1); return r ? rowFor(r) : { school: name, rank: null, note: "Forge has no ranking data for this school. get_federal_data covers every four-year college." }; }) }),
    ...(top && { top: view.rows.filter((r) => r.listed).slice(0, top).map((r) => ({ rank: r.rank, school: r.name, likely_range: r.range, score: r.score, scored_on: r.major ? majorLabel(r.major) : null, median_pay_year_4: r.pay[1] })) }),
  };
}

/** set_ranking_majors (also the MCP server's): saves the majors and says what the ranking now counts. */
export async function setRankingMajors(a: Record<string, unknown>, mutate: (fn: (ws: Workspace) => Workspace) => Promise<unknown>) {
  const all = Array.isArray(a.majors) ? toKeys(a.majors) : null;
  const rows = (Array.isArray(a.schools) ? a.schools.slice(0, 60) : []) as { school?: unknown; majors?: unknown }[];
  const schools = rows.map((x) => ({ name: String(x?.school ?? ""), id: forgeSchoolId(String(x?.school ?? "")), ...toKeys(x?.majors) }));
  const bad = [...(all?.unknown ?? []), ...schools.flatMap((s) => s.unknown)];
  if (bad.length) return { error: `Not saved: unknown majors ${bad.join(", ")}. Use ${MAJOR_KEYS.join(", ")}.` };
  const missing = schools.filter((s) => s.id == null).map((s) => s.name);
  const ok = schools.filter((s) => s.id != null);
  if (!all && !ok.length) return { error: missing.length ? `Not saved: Forge has no ranking data for ${missing.join(", ")}.` : "Nothing to save: pass majors, schools or both." };
  const change: CareerSettings = { ...(all && { targets: all.keys }), ...(ok.length && { schoolMajors: Object.fromEntries(ok.map((s) => [String(s.id), s.keys])) }) };
  let picks: ForgePicks | null = null;
  await mutate((ws) => {
    const next = { ...ws, careerSettings: mergeSettings(readCareerSettings(ws.careerSettings), change) };
    picks = picksFor(next);
    return next;
  });
  const now = picks as ForgePicks | null;
  const row = new Map(now ? rankFor(now).map((r) => [r.id, r]) : []);
  return {
    saved: true, majors_that_count: now?.majors ?? [],
    schools: ok.map((s) => { const r = row.get(s.id!); return { school: FORGE.schools.find((x) => x.id === s.id)!.name, majors: s.keys.length ? s.keys : "the shared majors", rank: r?.rank ?? null, scored_on: r?.major ?? null, ...(r?.offersNone && { note: "Offers none of these." }) }; }),
    ...(ok.length && !now?.majors.length && { note: "Saved, but majors for single schools only count once majors are picked for the whole list." }),
    ...(missing.length && { not_found: missing }),
  };
}

/** get_official_rankings's answer: named schools' ranks on every list, or one list's top schools. */
export function officialRankingsResult(a: { schools?: unknown; list?: unknown; top?: unknown; major?: unknown }) {
  const schools = strings(a.schools, 20);
  const major = typeof a.major === "string" && MAJOR_KEYS.includes(a.major) ? a.major : null;
  if (schools.length) {
    const pay = new Map(payRanking(major).map((r) => [r.id, r]));
    return {
      lists: LISTS, editions: OFFICIAL.editions, pay_list: { note: major ? `${PAY_NOTE} ${PAY_MAJOR_NOTE}` : PAY_OVERALL_NOTE, major },
      schools: schools.map((s) => {
        const hit = officialRanksOf(s);
        const id = federalSchool(s)?.id;
        const p = id == null ? undefined : pay.get(id);
        const payRow = p ? { pay: { rank: p.rank, median_pay: p.pay, ...(p.partial && { some_programs_withheld: true }) } } : {};
        return hit ? { ...hit, ...payRow } : { school: s, ranks: {}, ...payRow, note: "not on any published list Forge has" };
      }),
    };
  }
  const list = major ? "pay" : typeof a.list === "string" && LISTS[a.list] ? a.list : "usn";
  const top = Math.min(100, Math.max(1, Number.isInteger(a.top) ? (a.top as number) : 25));
  if (list === "pay") return { list: LISTS.pay, major: major && majorLabel(major), note: major ? `${PAY_NOTE} ${PAY_MAJOR_NOTE}` : PAY_OVERALL_NOTE, top: payRanking(major).slice(0, top).map(({ rank, name, state, pay, graduates, partial }) => ({ rank, name, state, median_pay: pay, graduates_measured: graduates, ...(partial && { some_programs_withheld: true }) })) };
  return { list: LISTS[list], top: (OFFICIAL.lists[list] ?? []).slice(0, top).map((e) => ({ rank: e.rank, name: e.name, state: e.state })) };
}

export async function runRankingTool(name: string, a: Record<string, unknown>, read: () => Promise<Workspace>, mutate: (fn: (ws: Workspace) => Workspace) => Promise<unknown>): Promise<string | null> {
  if (name === "get_ranked_list") return JSON.stringify(rankedListResult(await read(), a));
  if (name === "set_ranking_majors") return JSON.stringify(await setRankingMajors(a, mutate));
  if (name === "get_official_rankings") return JSON.stringify(officialRankingsResult(a));
  if (name === "get_federal_data") return JSON.stringify(federalResult(a));
  return null;
}
