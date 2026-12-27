import { NextRequest } from "next/server";
import { buildRankListView } from "@/lib/rank-list-view";
import { readOwnWorkspace } from "@/lib/rankings-me";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET: the List tab for iPhone apps released before the Forge ranking (newer ones read /api/rankings/forge). Read only. */
export async function GET(req: NextRequest) {
  const headers = { "cache-control": "no-store" };
  try {
    return Response.json(buildRankListView(await readOwnWorkspace(req)), { headers });
  } catch (err) {
    console.error("rank list failed", err instanceof Error ? err.message : "unknown");
    return Response.json({ error: "Couldn’t load the list." }, { status: 500, headers });
  }
}
