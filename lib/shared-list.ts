/**
 * What a "list" share link shows: the student's own ranked list and nothing else. Picked field by field, so a round,
 * a decision, a chance or anything added to the list later stays out.
 */
import { forgeList, type ForgeListView } from "./forge-list";
import { getShare } from "./share-store";
import { getWorkspace, type Workspace } from "./store";

export type SharedList = { name: string; view: Omit<ForgeListView, "mine" | "majorsPrompt"> & { readOnly: true; mine: { appId: string; name: string; school: number | null }[] } };

export function sharedList(ws: Workspace): SharedList {
  const { generated, count, majors, picks, rows, mine } = forgeList(ws);
  const own = new Set(mine.map((m) => m.school));
  return {
    name: (ws.applicant.name || "").trim().split(/\s+/)[0] || "",
    view: {
      readOnly: true, generated, count, majors, picks: { majors: picks.majors, schoolMajors: {}, source: "picked" },
      rows: rows.filter((r) => own.has(r.id)),
      mine: mine.map((m, i) => ({ appId: String(i), name: m.name, school: m.school })),
    },
  };
}

/** The list behind an active list link; null for any other token. */
export async function loadSharedList(token: string): Promise<SharedList | null> {
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(token)) return null;
  const share = await getShare(token);
  if (!share || share.revokedAt || share.scope !== "list") return null;
  const ws = await getWorkspace(share.workspaceId);
  return ws.shares.some((s) => s.token === token && s.scope === "list" && !s.revokedAt) ? sharedList(ws) : null;
}
