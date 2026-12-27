/**
 * The Forge ranking for one student: the majors that count for them, every ranked school, and where their own
 * applications land. The List tab, the public rankings page, the iPhone app, the copilot and the MCP server all
 * read this, so they agree.
 */
import rankingJson from "../public/data/forge-ranking.json";
import rankListModule from "../public/hub/rank-list.js";
import { majorKeysOf } from "./career-ranking";
import { readCareerSettings, type CareerSettings } from "./career-settings";
import { expandAlias } from "./college-aliases";
import { rankingLogo } from "./forge-logos";
import { majorsPrompt } from "./majors-prompt";
import { rankForge, type ForgeData, type ForgeRow, type ForgeSchool, type MajorCell } from "./forge-ranking";
import type { Workspace } from "./store";
import { statusInfo, type TrackedApp } from "./tracker";

export const FORGE = rankingJson as unknown as ForgeData;
const RL = rankListModule as unknown as { matchSchool: (name: string, schools: Named[]) => Named | null };
type Named = { id: number; name: string; full: string };
const NAMED: Named[] = FORGE.schools.map((s) => ({ id: s.id, name: s.name, full: s.name.replace("--", "-") }));
const BY_ID = new Map(FORGE.schools.map((s) => [s.id, s]));
export const MAJOR_KEYS = FORGE.meta.majors.map((m) => m.key);
export const LISTED_COUNT = FORGE.schools.filter((s) => s.listed).length;
export const majorLabel = (key: string) => FORGE.meta.majors.find((m) => m.key === key)?.label ?? key;

/** The ranking's school for a name ("UC Berkeley", "Penn State"), or null. */
export function forgeSchoolId(name: string, scorecardId?: number | null): number | null {
  if (scorecardId != null && BY_ID.has(scorecardId)) return scorecardId;
  const alias = expandAlias(name);
  return (RL.matchSchool(name, NAMED) ?? (alias ? RL.matchSchool(alias, NAMED) : null))?.id ?? null;
}

/** Whether the ranking has graduates in this major there. */
export const offersMajor = (id: number | undefined, key: string): boolean => id != null && !!BY_ID.get(id)?.majors[key];

export type ForgePicks = {
  majors: string[];
  schoolMajors: Record<string, string[]>;
  /** Where the majors come from: picked for the ranking, the profile's intended major, or nowhere. */
  source: "picked" | "intended" | "none";
};

export function picksOf(settings: CareerSettings | null, intended: string | undefined): ForgePicks {
  const known = (k: string[]) => k.filter((x) => MAJOR_KEYS.includes(x));
  const schoolMajors = Object.fromEntries(Object.entries(settings?.schoolMajors ?? {}).map(([id, k]) => [id, known(k)] as const).filter(([, k]) => k.length));
  if (settings?.targets) return { majors: known(settings.targets), schoolMajors, source: "picked" };
  const majors = known(majorKeysOf(intended));
  return { majors, schoolMajors, source: majors.length ? "intended" : "none" };
}
export const picksFor = (ws: Workspace | null): ForgePicks => picksOf(readCareerSettings(ws?.careerSettings), ws?.profile?.intended);

// Rankings only change with the majors, and most visitors share a few sets of them.
const cache = new Map<string, ForgeRow[]>();
const CACHE_MAX = 50;
export function rankFor(picks: Pick<ForgePicks, "majors" | "schoolMajors">): ForgeRow[] {
  const key = JSON.stringify([[...picks.majors].sort(), Object.entries(picks.schoolMajors).map(([id, k]) => [id, [...k].sort()]).sort()]);
  const hit = cache.get(key);
  if (hit) return hit;
  const rows = rankForge(FORGE, picks);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, rows);
  return rows;
}

export type ForgeRowView = ForgeRow & Pick<MajorCell, "pay" | "est" | "work" | "above" | "workEst" | "top" | "grads"> & {
  logo: string | null;
  usn: number | null; lac: number | null; forbes: number | null;
  niche: ForgeSchool["niche"]; top1: number | null;
  /** Majors this school offers, for picking its own. */
  offers: string[];
};
export type MyRow = { appId: string; name: string; round: string; school: number | null; outcome: "admitted" | "committed" | null };
export type ForgeListView = {
  generated: string; count: number;
  majors: { key: string; label: string; short: string }[];
  picks: ForgePicks;
  /** Every ranked school, then any of the student's own that sit outside the ranking. Best first. */
  rows: ForgeRowView[];
  /** The student's applications in list order; school is a row's id, or null when Forge has no data for it. */
  mine: MyRow[];
  /** What to paste into an AI agent to set majors school by school; null without applications. */
  majorsPrompt: string | null;
};

function viewRow(row: ForgeRow): ForgeRowView {
  const s = BY_ID.get(row.id)!;
  const c = s.majors[row.major ?? "all"];
  return {
    ...row, logo: rankingLogo(s.id, s.name), pay: c.pay, est: c.est, work: c.work, above: c.above, workEst: c.workEst, top: c.top, grads: c.grads,
    usn: s.usn, lac: s.lac, forbes: s.forbes, niche: s.niche, top1: s.top1, offers: MAJOR_KEYS.filter((k) => s.majors[k]),
  };
}

const schoolOf = (app: TrackedApp, colleges: Workspace["colleges"]) => {
  const c = app.slug ? colleges.find((x) => x.slug === app.slug) : undefined;
  return forgeSchoolId(c?.name ?? app.name, c?.scorecardId) ?? forgeSchoolId(app.name);
};
export function outcomeOf(app: TrackedApp): MyRow["outcome"] {
  if (statusInfo(app.status).stage !== "admitted") return null;
  return app.status === "committed" ? "committed" : "admitted";
}

export function forgeList(ws: Workspace | null, picks: ForgePicks = picksFor(ws)): ForgeListView {
  const ranked = rankFor(picks);
  const place = new Map(ranked.map((r, i) => [r.id, i]));
  const mine = (ws?.tracker.apps ?? []).map((app): MyRow => ({ appId: app.id, name: app.name, round: app.round, school: schoolOf(app, ws!.colleges), outcome: outcomeOf(app) }))
    .sort((a, b) => (a.school == null ? Infinity : place.get(a.school)!) - (b.school == null ? Infinity : place.get(b.school)!) || 0);
  const own = new Set(mine.map((m) => m.school));
  return {
    generated: FORGE.meta.generated, count: LISTED_COUNT, picks,
    majors: FORGE.meta.majors.map(({ key, label, short }) => ({ key, label, short })),
    rows: ranked.filter((r) => r.listed || own.has(r.id)).map(viewRow), mine,
    majorsPrompt: mine.length ? majorsPrompt(picks.majors.map(majorLabel)) : null,
  };
}

/** "Forge #12 · U.S. News #15 · Forbes #9", and a longer form for screen readers. */
export function summaryOf(r: ForgeRowView): { summary: string; detail: string } {
  const forge = r.listed ? `Forge #${r.rank}` : `Forge about #${r.rank}`;
  const usn = r.usn ? `U.S. News #${r.usn}` : r.lac ? `U.S. News liberal arts #${r.lac}` : null;
  const parts = [forge, usn, r.forbes ? `Forbes #${r.forbes}` : null].filter(Boolean);
  return { summary: parts.join(" · "), detail: [...parts, `likely between ${r.range[0]} and ${r.range[1]}`, r.major ? `scored on ${majorLabel(r.major)}` : null].filter(Boolean).join(" · ") };
}
