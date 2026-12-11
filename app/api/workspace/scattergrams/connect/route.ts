import { NextRequest } from "next/server";
import { getWorkspaceId } from "@/lib/workspace-cookie";
import { sameOrigin, sameSite } from "@/lib/same-site";
import { allow, clientIp } from "@/lib/rate-limit";
import { connectionStatus, deleteConnection, loadConnection } from "@/lib/scatter-connection";
import { connectPlatform, ConnectInputError } from "@/lib/scatter-connect";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CONNECTS_PER_HOUR = 10;
/** Across workspaces from one address, so new anonymous workspaces can't be used to test many tokens. */
const CONNECTS_PER_IP_HOUR = 30;

function json(body: unknown, status = 200, setCookie?: string): Response {
  const headers: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store" };
  if (setCookie) headers["set-cookie"] = setCookie;
  return new Response(JSON.stringify(body), { status, headers });
}

/** GET: which platform is connected and until when; never the token. */
export async function GET(req: NextRequest) {
  const { id, setCookie } = await getWorkspaceId(req);
  return json({ success: true, data: connectionStatus(await loadConnection(id)) }, 200, setCookie);
}

/** POST: connect Scoir or Maia with the session the bookmark read from the platform's own tab. */
export async function POST(req: NextRequest) {
  if (!sameSite(req)) return json({ success: false, error: "Not allowed." }, 403);
  const { id, setCookie } = await getWorkspaceId(req);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ success: false, error: "Invalid JSON body." }, 400, setCookie);
  }
  try {
    const hour = 60 * 60 * 1000;
    if (!(await allow(`scatter-connect-ip:${clientIp(req)}`, CONNECTS_PER_IP_HOUR, hour)) || !(await allow(`scatter-connect:${id}`, CONNECTS_PER_HOUR, hour))) {
      return json({ success: false, error: "Too many tries. Wait a while, then click the bookmark again." }, 429, setCookie);
    }
    const result = await connectPlatform(id, body);
    if (!result.ok) return json({ success: false, error: result.error }, result.status, setCookie);
    const { platform, connectedAt, expiresAt, student } = result.connection;
    return json({ success: true, data: { platform, connectedAt, expiresAt, student } }, 200, setCookie);
  } catch (error) {
    if (error instanceof ConnectInputError) return json({ success: false, error: error.message }, 400, setCookie);
    console.error("[scattergrams/connect] failed", error instanceof Error ? error.name : "unknown");
    return json({ success: false, error: "Couldn't connect. Try again." }, 500, setCookie);
  }
}

/** DELETE: disconnect and forget the stored sign-in. Saved scattergrams stay. */
export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return json({ success: false, error: "Not allowed." }, 403);
  const { id, setCookie } = await getWorkspaceId(req);
  await deleteConnection(id);
  return json({ success: true, data: null }, 200, setCookie);
}
