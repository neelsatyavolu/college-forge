/**
 * Copilot tools for the two ranking tabs: the Ranked list (the student's applications ordered by a weighted
 * average of the published rankings and their own career ranking) and Official rankings (the Forge ranking,
 * U.S. News, Forbes, Niche, WSJ and Princeton Review as published). Both read the same files and code the
 * tabs use, so the copilot's answer matches what the student sees.
 */
import careerData from "../public/data/career-ranking.json";
import kickstartJson from "../public/data/kickstart-ranking.json";
import officialData from "../public/data/official-rankings.json";
import rankListModule from "../public/hub/rank-list.js";
import type { ToolSpec } from "./chat-types";
import { KICK_LABELS, findKickstart, type KickCollege, type KickSchool, type KickstartData } from "./kickstart-ranking";
import type { Workspace } from "./store";
import type { CareerData } from "./career-ranking";
import { pathRanks } from "./career-settings";
import { listInputs } from "./decision-board";
import { majorKeysOf } from "./career-ranking";
import { listWeightsSchema, readCareerSettings, readListWeights, type ListWeights } from "./career-settings";
import { buildRankListView } from "./rank-list-view";

type Entry = { rank: number; name: string; state?: string };
type Official = {
  editions: Record<string, string>;
  lists: Record<string, Entry[]>;
  extra: { schools?: { name: string; usn?: number; lac?: number; forbes?: number; niche?: number }[] };
};
const OFFICIAL = officialData as unknown as Official;
const RL = rankListModule as unknown as { matchSchool: (name: string, schools: { name: string; full: string }[]) => { name: string } | null };

const LISTS: Record<string, string> = {
  forge: "Forge ranking (weighted average of the published lists)",
  usn: "U.S. News National Universities",
  lac: "U.S. News National Liberal Arts Colleges",
  forbes: "Forbes America's Top Colleges",
  niche: "Niche Best Colleges",
  wsj: "WSJ/College Pulse Best Colleges",
  prPublic: "Princeton Review Best Value (public)",
  prPrivate: "Princeton Review Best Value (private)",
};

export const SET_LIST_WEIGHTS_DESCRIPTION =
  "Sets how much each ranking counts in the student's Ranked list average: usn (U.S. News), forbes and career (My path), each 0-100. Only the ratio matters, 0 leaves a ranking out, one left out of the call keeps its value, and at least one must stay above 0. Equal values restore the default. Only when the student asks to change the weights.";

export const RANKING_TOOL_SPECS: ToolSpec[] = [
  {
    name: "get_kickstart_ranking",
    description:
      "The Kickstart ranking (Career rankings page, Kickstart tab): how well a college gets students into internships and a good first job or grad school (job quality is judged against graduates of the same major nationally). Ranks the U.S. News top 100 national universities and top 50 liberal arts colleges on one list, with schools inside a college (engineering, business) where the college reports them. Pass schools (names) for each one's rank, range, figures and sources, or top (1-50) for the top colleges.",
    parameters: {
      type: "object",
      properties: {
        schools: { type: "array", items: { type: "string" }, maxItems: 20 },
        top: { type: "integer", minimum: 1, maximum: 50 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_ranked_list",
    description:
      "The Ranked list tab: the student's applications (Portals/Progress, not the shortlist) ordered best first by the average of their U.S. News and Forbes ranks and the student's own career ranking (My path), using the weights the student set (equal unless changed; returned as weights); WSJ, Kickstart, Niche and Princeton Review are not counted. It measures reputation and outcomes, not admission chances. Use it when the student asks about the Ranked list, the order of their schools, or why one school sits above another.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "set_ranked_list_weights",
    description: SET_LIST_WEIGHTS_DESCRIPTION,
    parameters: {
      type: "object",
      properties: Object.fromEntries(["usn", "forbes", "career"].map((k) => [k, { type: "number", minimum: 0, maximum: 100 }])),
      additionalProperties: false,
    },
  },
  {
    name: "get_official_rankings",
    description:
      "The Official rankings tab. Pass schools (names) to get each one's rank on every list, or list (forge, usn, lac, forbes, niche, wsj, prPublic, prPrivate) and top (1-100, default 25) for that list's top schools as published.",
    parameters: {
      type: "object",
      properties: {
        schools: { type: "array", items: { type: "string" }, maxItems: 20 },
        list: { type: "string", enum: Object.keys(LISTS) },
        top: { type: "integer", minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
  },
];

/** The Ranked list as the tab shows it, for this workspace. */
export function rankedList(ws: Workspace) {
  const data = careerData as unknown as CareerData;
  const apps = ws.tracker.apps;
  const me = { intended: majorKeysOf(ws.profile.intended), settings: readCareerSettings(ws.careerSettings), schools: listInputs(ws, data.schools) };
  const career = apps.length ? pathRanks(data, me) : null;
  return buildRankListView(apps, careerData as unknown as { schools: Record<string, unknown>[] }, officialData, career, readListWeights(ws.careerSettings));
}

/** set_ranked_list_weights (also the MCP server's): the given weights over the saved ones, or why they can't be saved. */
export async function setRankedListWeights(a: Record<string, unknown>, mutate: (fn: (ws: Workspace) => Workspace) => Promise<unknown>): Promise<{ saved: ListWeights } | { error: string }> {
  let out: { saved: ListWeights } | { error: string } = { error: "Nothing was saved." };
  await mutate((ws) => {
    const next = listWeightsSchema.safeParse({ ...readListWeights(ws.careerSettings), ...a });
    if (!next.success) {
      out = { error: "Not saved: usn, forbes and career must each be 0-100, with at least one above 0." };
      return ws;
    }
    out = { saved: next.data };
    return { ...ws, careerSettings: { ...(readCareerSettings(ws.careerSettings) ?? {}), listWeights: next.data } };
  });
  return out;
}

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
    if (ranks[key]) continue;
    const e = RL.matchSchool(name, asSchools(entries)) as (Entry & { full: string }) | null;
    if (e) { ranks[key] = e.rank; school ??= e.name; }
  }
  return school ? { school, ranks } : null;
}

/** get_ranked_list's answer for this workspace (also the MCP server's). */
export function rankedListResult(ws: Workspace): { empty: string } | { how: string; weights: ListWeights; rows: unknown[] } {
  const view = rankedList(ws);
  if (!view.rows.length) return { empty: "The Ranked list is empty: it lists the student's applications (Portals/Progress), and they have none yet." };
  const weights = readListWeights(ws.careerSettings);
  return {
    how: `Applications ordered by the average rank, each ranking counted by its share of weights (the student can change them on the tab; usn = U.S. News national, a liberal arts rank converted to its national equivalent; forbes = Forbes America's Top Colleges; career = the student's My path career ranking, converted). Lower is better. It is not an admission-chance order: a school high on this list can still be a reach.`,
    weights,
    rows: view.rows.map((r) => ({ position: r.position, name: r.name, average: r.average, ranks: r.detail, outcome: r.outcome })),
  };
}

/** get_official_rankings's answer: named schools' ranks on every list, or one list's top schools. */
export function officialRankingsResult(a: { schools?: unknown; list?: unknown; top?: unknown }) {
  const schools = Array.isArray(a.schools) ? a.schools.filter((s): s is string => typeof s === "string" && !!s.trim()).slice(0, 20) : [];
  if (schools.length) {
    return {
      lists: LISTS, editions: OFFICIAL.editions,
      schools: schools.map((s) => officialRanksOf(s) ?? { school: s, ranks: {}, note: "not on any official list Forge has" }),
    };
  }
  const list = typeof a.list === "string" && LISTS[a.list] ? a.list : "forge";
  const top = Math.min(100, Math.max(1, Number.isInteger(a.top) ? (a.top as number) : 25));
  return { list: LISTS[list], top: (OFFICIAL.lists[list] ?? []).slice(0, top).map((e) => ({ rank: e.rank, name: e.name, state: e.state })) };
}

export const RANKING_LISTS = Object.keys(LISTS);

const KICK = kickstartJson as unknown as KickstartData;

function kickFigures(m: KickSchool["measures"]) {
  return Object.fromEntries(Object.entries(m).map(([k, f]) => [KICK_LABELS[k as keyof typeof KICK_LABELS][0], {
    value: f!.value, ...(f!.classYear ? { classYear: f!.classYear, monthsOut: f!.windowMonths } : {}), source: f!.url ?? null,
    ...(f!.estimated ? { estimated: "not published in a usable form; the average of colleges that publish it" } : {}),
    ...(f!.partial ? { partial: "published but missing a reporting rate or a 1-12 month window, so it counts for less" } : {}),
  }]));
}
const kickRow = (c: KickCollege) => ({
  name: c.name, rank: c.rank, likelyRange: c.range, score: c.score, figures: kickFigures(c.measures),
  schoolsInside: c.schools.map((s) => ({ name: s.name, rank: s.rank, likelyRange: s.range, figures: kickFigures(s.measures) })),
});

/** get_kickstart_ranking's answer: named colleges' rows, or the top colleges. */
export function kickstartResult(a: { schools?: unknown; top?: unknown }) {
  const how = `Score 0-100 among ${KICK.colleges.length} colleges. Weights: ${JSON.stringify(KICK.weights)} (quality = federal early earnings vs. the same major nationally, 1.2 = 20% above; outcome = career outcome rate, internship = share with an internship, launch = federal share working or in school 1 and 3 years out, coop = co-op or required internship, funding = funded internships; 1 = everyone, 0.5 = some; coop and funding are shown, not scored). Methodology: /rankings/methodology#kickstart.`;
  const schools = Array.isArray(a.schools) ? a.schools.filter((s): s is string => typeof s === "string" && !!s.trim()).slice(0, 20) : [];
  if (schools.length) {
    return {
      how,
      schools: schools.map((s) => {
        const c = findKickstart(KICK, s);
        if (c) return kickRow(c);
        const u = KICK.unranked.find((x) => x.name.toLowerCase().includes(s.trim().toLowerCase()));
        return u ? { name: u.name, found: false, note: `Not ranked: ${u.reason}` } : { name: s, found: false, note: "Not in the Kickstart Ranking: it covers only the U.S. News top 100 national universities and top 50 liberal arts colleges." };
      }),
    };
  }
  const top = Math.min(50, Math.max(1, Number.isInteger(a.top) ? (a.top as number) : 25));
  return { how, top: KICK.colleges.slice(0, top).map((c) => ({ rank: c.rank, name: c.name, likelyRange: c.range, score: c.score })) };
}

export async function runRankingTool(name: string, a: Record<string, unknown>, read: () => Promise<Workspace>, mutate: (fn: (ws: Workspace) => Workspace) => Promise<unknown>): Promise<string | null> {
  if (name === "get_ranked_list") {
    const r = rankedListResult(await read());
    return "empty" in r ? r.empty : JSON.stringify(r);
  }
  if (name === "set_ranked_list_weights") return JSON.stringify(await setRankedListWeights(a, mutate));
  if (name === "get_official_rankings") return JSON.stringify(officialRankingsResult(a));
  if (name === "get_kickstart_ranking") return JSON.stringify(kickstartResult(a));
  return null;
}
