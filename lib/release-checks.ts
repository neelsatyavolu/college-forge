import { releaseFor, zonedToUtcStamp } from "./decision-release";
import { readDoc, updateDoc } from "./doc-store";
import { statusInfo, type Tracker } from "./tracker";

/**
 * Release-time checks: when a school's decision comes out at a known time, its portal is checked a minute later
 * instead of at the next scheduled check. One small index (`release-checks/index.json`) lists every upcoming
 * timed release across workspaces with automatic checks on; the College Apps Worker pings
 * /api/cron/release-checks every minute, which reads it and checks what is due.
 *
 * The index is a hint: before checking, the endpoint re-reads the workspace and checks again that the time
 * still applies, so a stale entry never causes a check.
 */

export const RELEASE_INDEX_KEY = "release-checks/index.json";
/** How long after the release time the check runs. */
export const RELEASE_DELAY_MS = 60_000;
/** A check this far past its time (the Worker was down, say) is dropped; the scheduled checks cover it. */
export const RELEASE_GRACE_MS = 6 * 60 * 60_000;

export type ReleaseEntry = { w: string; a: string; at: number };
export type ReleaseIndex = { entries: ReleaseEntry[] };

const stampToMs = (stamp: string) =>
  Date.parse(`${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}T${stamp.slice(9, 11)}:${stamp.slice(11, 13)}:${stamp.slice(13, 15)}Z`);

/** The UTC instant (ms) a decision comes out, when its release time for the current decision date is known. */
export function releaseInstant(app: Tracker["apps"][number]): number | null {
  const date = app.decisionDate || app.portal?.decisionDate || "";
  const release = date ? releaseFor(app.decisionRelease, date) : undefined;
  if (!release?.time || !release.tz) return null;
  const ms = stampToMs(zonedToUtcStamp(release.date, release.time, release.tz));
  return Number.isFinite(ms) ? ms : null;
}

/** When each application's release check should run, for a workspace with automatic checks on and no decision yet. */
export function wantedChecks(workspaceId: string, tracker: Tracker, now = Date.now()): ReleaseEntry[] {
  if (!tracker.autocheck) return [];
  const out: ReleaseEntry[] = [];
  for (const app of tracker.apps) {
    const stage = statusInfo(app.status).stage;
    if (stage !== "working" && stage !== "waiting") continue;
    const at = releaseInstant(app);
    if (at != null && at + RELEASE_DELAY_MS > now) out.push({ w: workspaceId, a: app.id, at: at + RELEASE_DELAY_MS });
  }
  return out;
}

/**
 * Whether a release check still has work to do: the Decisions page checks the portal itself when its
 * countdown ends on screen, so a portal read successfully since the release isn't checked again. A check
 * that failed (portals are slow at release time) still gets this one.
 */
export function checkedSinceRelease(app: Tracker["apps"][number], entry: ReleaseEntry): boolean {
  return !!app.portal?.ok && app.portal.checkedAt >= entry.at - RELEASE_DELAY_MS;
}

const sameEntries = (x: ReleaseEntry[], y: ReleaseEntry[]) =>
  x.length === y.length && x.every((e) => y.some((f) => f.a === e.a && f.at === e.at));

/** The index with one workspace's entries replaced, and anything past its grace period dropped. */
export function withWorkspace(index: ReleaseIndex | null, workspaceId: string, wanted: ReleaseEntry[], now = Date.now()): ReleaseIndex {
  const others = (index?.entries ?? []).filter((e) => e.w !== workspaceId && e.at + RELEASE_GRACE_MS > now);
  return { entries: [...others, ...wanted].sort((p, q) => p.at - q.at) };
}

/** Entries due now (their minute has passed, within the grace period). */
export function dueEntries(index: ReleaseIndex | null, now = Date.now()): ReleaseEntry[] {
  return (index?.entries ?? []).filter((e) => e.at <= now && e.at + RELEASE_GRACE_MS > now);
}

/**
 * After a workspace write: keeps its index entries in step when its timed releases changed. Compares the
 * workspace before and after, so the index is only touched when a release time, decision date, status or
 * the automatic-check switch moved.
 */
export async function syncReleaseChecks(workspaceId: string, before: Tracker, after: Tracker, now = Date.now()): Promise<void> {
  const wanted = wantedChecks(workspaceId, after, now);
  if (sameEntries(wantedChecks(workspaceId, before, now), wanted)) return;
  await updateDoc<ReleaseIndex>(RELEASE_INDEX_KEY, (current) => withWorkspace(current, workspaceId, wanted, now));
}

/** The index as stored, or null when there is none. */
export const readReleaseIndex = () => readDoc<ReleaseIndex>(RELEASE_INDEX_KEY);

/**
 * Re-lists a workspace from its saved state when `index` (read once per sweep) disagrees: the hourly sweep's
 * repair, and the backfill for times saved before release checks existed.
 */
export async function reconcileReleaseChecks(workspaceId: string, tracker: Tracker, index: ReleaseIndex | null, now = Date.now()): Promise<void> {
  const wanted = wantedChecks(workspaceId, tracker, now);
  const listed = (index?.entries ?? []).filter((e) => e.w === workspaceId && e.at > now);
  if (sameEntries(listed, wanted)) return;
  await updateDoc<ReleaseIndex>(RELEASE_INDEX_KEY, (current) => withWorkspace(current, workspaceId, wanted, now));
}

const sameEntry = (e: ReleaseEntry, d: ReleaseEntry) => d.w === e.w && d.a === e.a && d.at === e.at;

/**
 * Takes what is due off the index and returns it, so two overlapping runs never check the same release.
 * Expired entries go too.
 */
export async function claimDue(now = Date.now()): Promise<ReleaseEntry[]> {
  let claimed: ReleaseEntry[] = [];
  await updateDoc<ReleaseIndex>(RELEASE_INDEX_KEY, (current) => {
    claimed = dueEntries(current, now); // updateDoc may replay this; the last run is the one saved
    return { entries: (current?.entries ?? []).filter((e) => e.at > now) };
  });
  return claimed;
}

/** Puts back claimed entries a run didn't get to, for the next minute. */
export async function returnEntries(left: ReleaseEntry[]): Promise<void> {
  if (!left.length) return;
  await updateDoc<ReleaseIndex>(RELEASE_INDEX_KEY, (current) => {
    const entries = current?.entries ?? [];
    return { entries: [...entries, ...left.filter((e) => !entries.some((f) => sameEntry(e, f)))].sort((p, q) => p.at - q.at) };
  });
}

/** Account deletion: the workspace's upcoming release checks come off the index. */
export async function dropReleaseChecks(workspaceId: string, now = Date.now()): Promise<void> {
  const index = await readReleaseIndex();
  if (!index?.entries.some((e) => e.w === workspaceId)) return;
  await updateDoc<ReleaseIndex>(RELEASE_INDEX_KEY, (current) => withWorkspace(current, workspaceId, [], now));
}
