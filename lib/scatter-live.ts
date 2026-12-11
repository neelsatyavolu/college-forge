/**
 * Look up one college's scattergram live from the student's connected Scoir or Maia account and save
 * it. Used by the Scattergrams tab, the copilot and the MCP get_scattergrams tool, so all three agree.
 */
import { allow } from "./rate-limit";
import { CATALOG } from "./explore-catalog";
import { US_NEWS_BY_SLUG, US_NEWS_TOP_250 } from "./us-news-rankings";
import { getWorkspace, readScattergramText, writeScattergramText } from "./store";
import { deleteConnection, loadConnection, type ScatterConnection } from "./scatter-connection";
import { decodeScattergramDoc, mergeLiveCollege, ScattergramInputError, visibleDoc, type CollegeScattergram, type ScatterPlatform, type ScattergramDoc, type LiveCollege } from "./scattergrams";
import { PlatformError } from "./scatter-platforms/http";
import { pickScoirCollege, scoirScattergram, scoirSearch, type ScoirHit } from "./scatter-platforms/scoir";
import { maiaNidFor, maiaScattergram } from "./scatter-platforms/maia";

export const FRESH_MS = 7 * 24 * 60 * 60 * 1000;
const PER_SECOND = 1;
const PER_HOUR = 60;
const MAX_CANDIDATES = 8;

export type LiveError = "not_connected" | "reconnect" | "busy" | "rate_limited" | "not_found" | "unknown_college" | "unavailable" | "full";

export type LiveResult =
  | { ok: true; college: CollegeScattergram; cached: boolean; platform: ScatterPlatform; doc: ScattergramDoc }
  | { ok: false; error: LiveError; platform: ScatterPlatform | null; candidates?: ScoirHit[] };

type CollegeFacts = { slug: string; name: string; rank: number | null; scorecardId: number | null; state: string | null };

/** Any college the student might look up: their own list, the U.S. News top 250 and the Explore catalog. */
export function collegeFacts(slug: string, list: { slug: string; name: string }[] = []): CollegeFacts | null {
  const usn = US_NEWS_TOP_250.find((c) => c.slug === slug);
  const cat = CATALOG.find((c) => c.slug === slug);
  const own = list.find((c) => c.slug === slug);
  const name = own?.name ?? usn?.name ?? cat?.name;
  if (!name) return null;
  return { slug, name, rank: US_NEWS_BY_SLUG.get(slug)?.rank ?? null, scorecardId: usn?.scorecardId ?? cat?.id ?? null, state: usn?.state ?? cat?.state ?? null };
}

const fail = (error: LiveError, platform: ScatterPlatform | null, candidates?: ScoirHit[]): LiveResult => ({ ok: false, error, platform, ...(candidates ? { candidates } : {}) });

async function fetchScoir(c: ScatterConnection, college: CollegeFacts, existing: CollegeScattergram | undefined, scid: string | undefined): Promise<LiveCollege | LiveResult> {
  let id = scid ?? (existing?.source === "scoir" ? existing.platformId ?? undefined : undefined);
  if (!id) {
    const hits = await scoirSearch(c.token, college.name);
    const picked = pickScoirCollege(hits, college);
    if (!picked) return fail("not_found", "scoir", hits.slice(0, MAX_CANDIDATES));
    id = picked;
  }
  const out = await scoirScattergram(c.token, c.schoolId, id);
  return { slug: college.slug, name: college.name, rank: college.rank, source: "scoir", platformId: id, points: out.points, averages: out.averages };
}

async function fetchMaia(c: ScatterConnection, college: CollegeFacts, existing: CollegeScattergram | undefined): Promise<{ entry: LiveCollege; student: ScatterConnection["student"] } | LiveResult> {
  const nid = await maiaNidFor(c.token, { scorecardId: college.scorecardId, name: college.name, nid: existing?.source !== "scoir" ? existing?.maiaNid : null });
  if (!nid) return fail("not_found", "maia");
  const out = await maiaScattergram(c.token, c.schoolId, c.studentUid, nid);
  return {
    entry: { slug: college.slug, name: college.name, rank: college.rank, source: "maia", platformId: null, maiaNid: nid, points: out.points, averages: out.averages },
    student: out.student ?? c.student,
  };
}

export async function fetchLive(workspaceId: string, slug: string, opts: { refresh?: boolean; scid?: string; now?: number } = {}): Promise<LiveResult> {
  const now = opts.now ?? Date.now();
  const connection = await loadConnection(workspaceId, now);
  if (!connection) return fail("not_connected", null);
  const platform = connection.platform;
  const ws = await getWorkspace(workspaceId);
  const college = collegeFacts(slug, ws.colleges);
  if (!college) return fail("unknown_college", platform);

  const stored = decodeScattergramDoc(await readScattergramText(workspaceId));
  const existing = stored?.colleges[slug];
  if (existing && (existing.source ?? "maia") === platform && !opts.refresh && !opts.scid && now - existing.fetchedAt < FRESH_MS && stored) {
    return { ok: true, college: existing, cached: true, platform, doc: visibleDoc(stored) };
  }
  if (!(await allow(`scatter-live:${workspaceId}:s`, PER_SECOND, 1000, now)) || !(await allow(`scatter-live:${workspaceId}:h`, PER_HOUR, 60 * 60 * 1000, now))) {
    return fail("rate_limited", platform);
  }

  let entry: LiveCollege;
  let student = connection.student;
  try {
    if (platform === "scoir") {
      const out = await fetchScoir(connection, college, existing, opts.scid);
      if ("ok" in out) return out;
      entry = out;
    } else {
      const out = await fetchMaia(connection, college, existing);
      if ("ok" in out) return out;
      entry = out.entry;
      student = out.student;
    }
  } catch (e) {
    if (!(e instanceof PlatformError)) throw e;
    if (e.kind === "expired") {
      await deleteConnection(workspaceId);
      return fail("reconnect", platform);
    }
    return fail(e.kind === "busy" ? "busy" : e.kind === "not_found" ? "not_found" : "unavailable", platform);
  }

  try {
    // Re-read just before writing so a lookup that finished meanwhile isn't lost.
    const latest = decodeScattergramDoc(await readScattergramText(workspaceId));
    const doc = mergeLiveCollege(latest, entry, student, now);
    await writeScattergramText(workspaceId, JSON.stringify(doc));
    return { ok: true, college: doc.colleges[slug], cached: false, platform, doc: visibleDoc(doc) };
  } catch (e) {
    if (e instanceof ScattergramInputError) return fail("full", platform);
    throw e;
  }
}
