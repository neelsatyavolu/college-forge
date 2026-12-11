import { NextRequest } from "next/server";
import { getWorkspaceId } from "@/lib/workspace-cookie";
import { sameSite } from "@/lib/same-site";
import { fetchLive, type LiveError } from "@/lib/scatter-live";
import type { ScatterPlatform } from "@/lib/scattergrams";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/;
const SCID = /^[1-9]\d{0,14}$/;
const NAMES: Record<ScatterPlatform, string> = { scoir: "Scoir", maia: "Maia" };

function json(body: unknown, status = 200, setCookie?: string): Response {
  const headers: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store" };
  if (setCookie) headers["set-cookie"] = setCookie;
  return new Response(JSON.stringify(body), { status, headers });
}

/** A fixed sentence and status per error; nothing from the platform's own answer is passed on. */
function describe(error: LiveError, platform: ScatterPlatform | null, hasCandidates: boolean): { status: number; message: string } {
  const p = platform ? NAMES[platform] : "Scoir or Maia";
  switch (error) {
    case "not_connected": return { status: 200, message: "Connect Scoir or Maia first." };
    case "reconnect": return { status: 200, message: `Your ${p} sign-in expired. Click the Connect ${p} bookmark on ${p} to reconnect.` };
    case "not_found": return { status: 200, message: hasCandidates ? `${p} has a few colleges with that name. Which one?` : `${p} doesn't have this college.` };
    case "not_enabled": return { status: 200, message: `Your school doesn't share scattergrams in ${p}.` };
    case "busy": return { status: 429, message: `${p} is busy right now. Try again in a minute.` };
    case "rate_limited": return { status: 429, message: "Too many lookups at once. Try again in a moment." };
    case "unknown_college": return { status: 400, message: "College Forge doesn't know that college." };
    case "full": return { status: 409, message: "You've saved the most colleges College Forge keeps. Delete the saved data, then look schools up again." };
    // 200 like the others: a 502 from a function can reach the browser as Vercel's own error page instead of this JSON.
    default: return { status: 200, message: `${p} didn't answer. Try again later.` };
  }
}

/** POST { slug, refresh?, scid? }: one college's scattergram from the connected platform. */
export async function POST(req: NextRequest) {
  if (!sameSite(req)) return json({ success: false, error: "Not allowed." }, 403);
  const { id, setCookie } = await getWorkspaceId(req);
  let body: { slug?: unknown; refresh?: unknown; scid?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ success: false, error: "Invalid JSON body." }, 400, setCookie);
  }
  if (typeof body?.slug !== "string" || !SLUG.test(body.slug)) return json({ success: false, error: "Pick a college." }, 400, setCookie);
  if (body.scid !== undefined && (typeof body.scid !== "string" || !SCID.test(body.scid))) return json({ success: false, error: "Pick a college." }, 400, setCookie);
  try {
    const r = await fetchLive(id, body.slug, { refresh: body.refresh === true, scid: body.scid as string | undefined });
    if (r.ok) return json({ success: true, data: { slug: body.slug, cached: r.cached, platform: r.platform, scattergrams: r.doc } }, 200, setCookie);
    const { status, message } = describe(r.error, r.platform, Boolean(r.candidates?.length));
    if (r.error !== "not_connected") console.warn("[scattergrams/lookup]", r.platform ?? "none", r.error);
    const candidates = r.candidates?.map((c) => ({ scid: c.scid, name: c.name, state: c.state }));
    return json({ success: false, error: message, code: r.error, platform: r.platform, ...(candidates?.length ? { candidates } : {}) }, status, setCookie);
  } catch (error) {
    console.error("[scattergrams/lookup] failed", error instanceof Error ? error.name : "unknown");
    return json({ success: false, error: "Couldn't look that up. Try again." }, 500, setCookie);
  }
}
