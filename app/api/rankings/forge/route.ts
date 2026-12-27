import { NextRequest } from "next/server";
import { forgeList, MAJOR_KEYS, picksFor } from "@/lib/forge-list";
import { readOwnWorkspace } from "@/lib/rankings-me";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET ?majors=econ,cs: the Forge ranking with the visitor's saved majors and where their own applications land.
 * `majors` tries other majors without saving them (empty for none); PUT /api/rankings/me saves. Read only.
 */
export async function GET(req: NextRequest) {
  const headers = { "cache-control": "no-store" };
  try {
    const ws = await readOwnWorkspace(req);
    const asked = req.nextUrl.searchParams.get("majors");
    const saved = picksFor(ws);
    const picks = asked == null ? saved : { ...saved, majors: MAJOR_KEYS.filter((k) => asked.split(",", MAJOR_KEYS.length).includes(k)), source: "picked" as const };
    return Response.json({ ...forgeList(ws, picks), workspace: !!ws }, { headers });
  } catch (err) {
    console.error("forge ranking failed", err instanceof Error ? err.message : "unknown");
    return Response.json({ error: "Couldn’t load the ranking." }, { status: 500, headers });
  }
}
