import { NextRequest } from "next/server";
import { decisionWeightsSchema, weightShares } from "@/lib/decision-weights";
import { NO_STORE, readOwnBoard } from "@/lib/decision-board-route";
import { allow } from "@/lib/rate-limit";
import { sameSite } from "@/lib/same-site";
import { updateWorkspace } from "@/lib/store";
import { getWorkspaceId } from "@/lib/workspace-cookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET: the Decision board for the visitor's own workspace (lib/decision-board.ts). Read only. */
export async function GET(req: NextRequest) {
  try {
    const own = await readOwnBoard(req);
    if (!own) return Response.json({ error: "Open your hub first so there is a workspace." }, { status: 400, headers: NO_STORE });
    return Response.json(own.board, { headers: NO_STORE });
  } catch (err) {
    console.error("decision board failed", err instanceof Error ? err.name : "unknown");
    return Response.json({ error: "Couldn’t load the decision board." }, { status: 500, headers: NO_STORE });
  }
}

const fail = (status: number, error: string) => Response.json({ error }, { status, headers: NO_STORE });

/** PUT {weights}: how much each priority counts for this student. Answers with the reordered board. */
export async function PUT(req: NextRequest) {
  if (!sameSite(req)) return fail(403, "Not allowed.");
  const text = await req.text().catch(() => "");
  if (text.length > 1_000) return fail(413, "Request too large.");
  let body: { weights?: unknown } | null;
  try { body = JSON.parse(text); } catch { return fail(400, "Invalid JSON."); }
  const weights = decisionWeightsSchema.safeParse(body?.weights);
  if (!weights.success) return fail(400, "Give each priority a whole number from 0 to 100, with at least one above 0.");
  try {
    if (!(await readOwnBoard(req))) return fail(400, "Open your hub first so there is a workspace.");
    const key = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    if (!(await allow(`decision-weights:${key}`, 300, 60 * 60 * 1000))) return fail(429, "Too many changes. Try again later.");
    const { id } = await getWorkspaceId(req);
    await updateWorkspace(id, (ws) => ({ ...ws, decisionWeights: weightShares(weights.data) }));
    return Response.json((await readOwnBoard(req))!.board, { headers: NO_STORE });
  } catch (err) {
    console.error("decision weights save failed", err instanceof Error ? err.name : "unknown");
    return fail(500, "Couldn’t save your priorities. Try again.");
  }
}
