/**
 * Look up one college's scattergram live from the student's connected Scoir or Maia account and save
 * it. Used by the Scattergrams tab, the copilot and the MCP get_scattergrams tool, so all three agree.
 */
import { allow } from "./rate-limit";
import { listDocs } from "./doc-store";
import { CATALOG, searchCatalog } from "./explore-catalog";
import { US_NEWS_BY_SLUG, US_NEWS_TOP_250 } from "./us-news-rankings";
import { getWorkspace, readScattergramText, writeScattergramText } from "./store";
import { deleteConnection, jwtExpiry, loadConnection, MAX_CONNECTION_MS, saveConnection, type ScatterConnection } from "./scatter-connection";
import { collegesFor, decodeScattergramDoc, mergeLiveCollege, ScattergramInputError, visibleDoc, type CollegeScattergram, type ScatterPlatform, type ScattergramDoc, type LiveCollege } from "./scattergrams";
import { PlatformError } from "./scatter-platforms/http";
import { pickScoirCollege, scoirNameVariants, scoirScattergram, scoirSearch, type ScoirHit } from "./scatter-platforms/scoir";
import { maiaNidFor, maiaRefresh, maiaScattergram } from "./scatter-platforms/maia";
import { findImported, loadScattergrams, scattergramToolResult } from "./scattergram-summary";

export const FRESH_MS = 7 * 24 * 60 * 60 * 1000;
const PER_SECOND = 1;
/** Lookups a student may make an hour; each is about five small platform calls. */
export const PER_HOUR = 300;
/** How long a lookup waits for its one-a-second turn before giving up (the copilot fires them back to back). */
const TURN_WAIT_MS = 5000;
const TURN_POLL_MS = 200;

/** Waits for this workspace's one-a-second slot instead of refusing at once. */
async function waitTurn(workspaceId: string, now: number): Promise<boolean> {
  const started = Date.now();
  for (;;) {
    const elapsed = Date.now() - started;
    if (await allow(`scatter-live:${workspaceId}:s`, PER_SECOND, 1000, now + elapsed)) return true;
    if (elapsed >= TURN_WAIT_MS) return false;
    await new Promise((done) => setTimeout(done, TURN_POLL_MS));
  }
}
const MAX_CANDIDATES = 8;

export type LiveError = "not_connected" | "reconnect" | "not_enabled" | "busy" | "rate_limited" | "not_found" | "unknown_college" | "unavailable" | "full";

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

async function fetchScoir(c: ScatterConnection, college: CollegeFacts, existing: CollegeScattergram | undefined, scid: string | undefined): Promise<{ entry: LiveCollege; student: ScatterConnection["student"] } | LiveResult> {
  let id = scid ?? (existing?.source === "scoir" ? existing.platformId ?? undefined : undefined);
  if (!id) {
    // Scoir's search misses U.S. News spellings ("--Ann Arbor"), so shorter names are tried until one matches.
    let hits: ScoirHit[] = [];
    let picked: string | null = null;
    for (const name of scoirNameVariants(college.name)) {
      const found = await scoirSearch(c.token, name);
      if (!hits.length) hits = found;
      picked = pickScoirCollege(found, college);
      if (picked) break;
    }
    if (!picked) return fail("not_found", "scoir", hits.slice(0, MAX_CANDIDATES));
    id = picked;
  }
  const out = await scoirScattergram(c.token, c.schoolId, id);
  return {
    entry: { slug: college.slug, name: college.name, rank: college.rank, source: "scoir", platformId: id, points: out.points, averages: out.averages },
    student: out.student ?? c.student,
  };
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

/** Renew Maia's access token when it has under two minutes left (Maia's own app does the same). */
const RENEW_BEFORE_MS = 2 * 60 * 1000;

async function renewMaia(workspaceId: string, c: ScatterConnection & { refreshToken: string }): Promise<ScatterConnection> {
  const renewed = await maiaRefresh(c.refreshToken);
  const next: ScatterConnection = {
    ...c, token: renewed.token, refreshToken: renewed.refreshToken, accessExpiresAt: jwtExpiry(renewed.token),
    expiresAt: Math.min(c.connectedAt + MAX_CONNECTION_MS, jwtExpiry(renewed.refreshToken) ?? c.expiresAt),
  };
  await saveConnection(workspaceId, next);
  return next;
}

async function freshMaia(workspaceId: string, c: ScatterConnection, now: number): Promise<ScatterConnection> {
  if (!c.refreshToken || (c.accessExpiresAt ?? jwtExpiry(c.token) ?? Infinity) - now > RENEW_BEFORE_MS) return c;
  return renewMaia(workspaceId, { ...c, refreshToken: c.refreshToken });
}

/** Maia refresh tokens last two hours from their last use; the hourly sweep renews any with less than this left. */
const KEEP_ALIVE_WITHIN_MS = 90 * 60 * 1000;
const CONNECTIONS_PREFIX = "scatter-connections/";

/**
 * Keeps Maia connections alive between lookups (called from the hourly cron). A refused renewal deletes the
 * connection; a busy or unreachable Maia leaves it for the next hour.
 */
export async function renewMaiaConnections(now = Date.now()): Promise<{ renewed: number; dropped: number }> {
  let renewed = 0;
  let dropped = 0;
  for (const key of await listDocs(CONNECTIONS_PREFIX)) {
    const id = key.slice(CONNECTIONS_PREFIX.length).replace(/\.json$/, "");
    const c = await loadConnection(id, now).catch(() => null);
    if (!c || c.platform !== "maia" || !c.refreshToken || c.expiresAt - now > KEEP_ALIVE_WITHIN_MS) continue;
    if (c.connectedAt + MAX_CONNECTION_MS - now <= 0) continue;
    try {
      await renewMaia(id, { ...c, refreshToken: c.refreshToken });
      renewed++;
    } catch (e) {
      if (e instanceof PlatformError && e.kind === "expired") {
        await deleteConnection(id);
        dropped++;
      } else if (!(e instanceof PlatformError)) {
        console.error("maia keep-alive failed", e instanceof Error ? e.name : "unknown");
      }
    }
  }
  return { renewed, dropped };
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
  const existing = collegesFor(stored, platform)[slug];
  if (existing && (existing.source ?? "maia") === platform && !opts.refresh && !opts.scid && now - existing.fetchedAt < FRESH_MS && stored) {
    return { ok: true, college: existing, cached: true, platform, doc: visibleDoc(stored) };
  }
  if (!(await allow(`scatter-live:${workspaceId}:h`, PER_HOUR, 60 * 60 * 1000, now)) || !(await waitTurn(workspaceId, now))) {
    return fail("rate_limited", platform);
  }

  let entry: LiveCollege;
  let student = connection.student;
  try {
    if (platform === "scoir") {
      const out = await fetchScoir(connection, college, existing, opts.scid);
      if ("ok" in out) return out;
      entry = out.entry;
      student = out.student;
    } else {
      const out = await fetchMaia(await freshMaia(workspaceId, connection, now), college, existing);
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
    if (e.kind === "unavailable") console.warn("[scattergrams/live]", platform, e.detail || "no detail");
    const kinds: Partial<Record<string, LiveError>> = { busy: "busy", not_found: "not_found", forbidden: "not_enabled" };
    return fail(kinds[e.kind] ?? "unavailable", platform);
  }

  try {
    // Re-read just before writing so a lookup that finished meanwhile isn't lost.
    const latest = decodeScattergramDoc(await readScattergramText(workspaceId));
    const doc = mergeLiveCollege(latest, entry, student, now);
    await writeScattergramText(workspaceId, JSON.stringify(doc));
    return { ok: true, college: collegesFor(doc, platform)[slug], cached: false, platform, doc: visibleDoc(doc) };
  } catch (e) {
    if (e instanceof ScattergramInputError) return fail("full", platform);
    throw e;
  }
}

/**
 * A college's slug from an exact slug, name or alias: the student's list first, then the rankings and
 * catalog. No partial matches: a guess ("Washington") would fetch and save the wrong college.
 */
export function resolveCollegeSlug(query: string, list: { slug: string; name: string }[] = []): string | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const all: { slug: string; name: string; alias?: string }[] = [...list, ...US_NEWS_TOP_250, ...CATALOG];
  const hit =
    all.find((c) => c.slug === q) ||
    all.find((c) => c.name.toLowerCase() === q || c.alias?.toLowerCase().split(/[,;|]/).some((a) => a.trim() === q));
  return hit ? hit.slug : null;
}

const TOOL_ERRORS: Record<LiveError, string> = {
  not_connected: "Not connected.",
  reconnect: "The student's sign-in expired. Ask them to click the Connect bookmark again on the platform's site (Scattergrams tab has the steps).",
  not_enabled: "The student's high school doesn't share scattergrams on this platform.",
  busy: "The platform is busy right now; try again in a minute.",
  rate_limited: "Too many lookups at once; try again in a moment.",
  not_found: "The platform has no single match for this college; the student can pick it in the Scattergrams tab.",
  unknown_college: "No college has exactly that name. Call again with the college's full official name (e.g. \"Washington University in St. Louis\").",
  unavailable: "The platform didn't answer; try again later.",
  full: "The saved-colleges limit is reached; the student can delete saved data in the Scattergrams tab.",
};

/**
 * get_scattergrams for the copilot and MCP: a school that isn't saved yet is looked up live when the
 * student has connected Scoir or Maia, so the assistant's answer matches what the tab would show.
 */
export async function scattergramsForTool(workspaceId: string, school?: string) {
  const ws = await getWorkspace(workspaceId);
  const doc = await loadScattergrams(workspaceId);
  const wanted = school?.trim();
  if (!wanted || (doc && findImported(doc, wanted))) return scattergramToolResult(doc, ws, school);
  if (!(await loadConnection(workspaceId))) return scattergramToolResult(doc, ws, school);
  let slug = resolveCollegeSlug(wanted, ws.colleges);
  if (!slug) {
    // A short name ("Rice") resolves when only one college matches; otherwise the copilot gets the choices.
    const matches = searchCatalog(wanted, MAX_CANDIDATES);
    if (matches.length === 1) slug = matches[0].slug;
    else if (matches.length) return { ...scattergramToolResult(doc, ws, school), found: false, candidates: matches.map((c) => c.name), live_lookup: "Several colleges match. Call again with one of these exact names." };
  }
  const live = slug ? await fetchLive(workspaceId, slug) : fail("unknown_college", null);
  if (live.ok) return scattergramToolResult(live.doc, ws, slug!);
  return { ...scattergramToolResult(doc, ws, school), live_lookup: TOOL_ERRORS[live.error] };
}
