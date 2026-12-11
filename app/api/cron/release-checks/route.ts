import { createHash, timingSafeEqual } from "node:crypto";
import { getWorkspace } from "@/lib/store";
import { runChecks } from "@/lib/portal-check";
import { checkedSinceRelease, claimDue, dueEntries, readReleaseIndex, returnEntries, wantedChecks, type ReleaseEntry } from "@/lib/release-checks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Workspaces not started by then go back on the index for the next minute's run. */
const BUDGET_MS = 180_000;
/** Many students share a release time (Ivy Day), so workspaces are checked a few at a time. */
const WORKSPACES_AT_ONCE = 8;
const digest = (s: string) => createHash("sha256").update(s).digest();

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  return !!secret && timingSafeEqual(digest(given), digest(secret));
}

/** Checks one workspace's due releases; the workspace must still give each the same moment. Returns how many ran. */
async function checkWorkspace(workspaceId: string, entries: ReleaseEntry[]): Promise<number> {
  const ws = await getWorkspace(workspaceId);
  const earliest = Math.min(...entries.map((e) => e.at));
  const stillWanted = wantedChecks(workspaceId, ws.tracker, earliest - 1);
  const appIds = entries
    .filter((e) => stillWanted.some((w) => w.a === e.a && w.at === e.at))
    .filter((e) => { const app = ws.tracker.apps.find((a) => a.id === e.a); return !!app && !checkedSinceRelease(app, e); })
    .map((e) => e.a);
  if (!appIds.length) return 0;
  return (await runChecks(workspaceId, { appIds, automatic: true, concurrency: 4, notify: true })).length;
}

/**
 * Every minute (pinged by the College Apps Worker's cron): checks each school whose decision release time
 * passed at least a minute ago (lib/release-checks.ts), so the student doesn't wait for the next scheduled
 * check. Most minutes nothing is due and this is one small read.
 */
async function sweep(req: Request) {
  if (!authorized(req)) return new Response("unauthorized", { status: 401 });
  const started = Date.now();
  if (!dueEntries(await readReleaseIndex(), started).length) return Response.json({ checked: 0 });
  const claimed = await claimDue(started);
  const byWorkspace = new Map<string, ReleaseEntry[]>();
  for (const e of claimed) byWorkspace.set(e.w, [...(byWorkspace.get(e.w) ?? []), e]);
  const queue = [...byWorkspace.keys()];
  let checked = 0;
  const worker = async () => {
    while (queue.length && Date.now() - started < BUDGET_MS) {
      const workspaceId = queue.shift()!;
      try {
        checked += await checkWorkspace(workspaceId, byWorkspace.get(workspaceId)!);
      } catch (err) {
        // One try per release time; the scheduled checks still come after it.
        console.error("release check failed for a workspace", err instanceof Error ? err.name : "unknown");
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(WORKSPACES_AT_ONCE, queue.length) }, worker));
  await returnEntries(queue.flatMap((id) => byWorkspace.get(id)!));
  return Response.json({ checked, left: queue.length, ms: Date.now() - started });
}

export const POST = sweep;
export const GET = sweep;
