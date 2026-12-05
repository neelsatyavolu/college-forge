import { NextRequest } from "next/server";
import { getSession } from "@/lib/workspace-cookie";
import { allow } from "@/lib/rate-limit";
import { cleanEmail } from "@/lib/parents";
import { PangramError, signIn } from "@/lib/pangram";
import { deletePangram, readPangram, savePangram, SIGNIN_FAILED } from "@/lib/pangram-login";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The student's Pangram account. GET {connected, email (partly hidden)}, plus {failed, error} after Pangram refused
 * the saved login (re-entering it with connect clears that); POST {action:"connect", email,
 * password} checks the login with Pangram and saves it only if Pangram accepts it; {action:"disconnect"}.
 * The password never comes back out.
 */

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const fail = (error: string, status = 400) => json({ success: false, error }, status);

function maskEmail(email: string): string {
  const [user = "", domain = ""] = email.split("@");
  return `${user.slice(0, 1)}${"•".repeat(Math.max(1, Math.min(6, user.length - 1)))}@${domain}`;
}

/** A sibling *.xanom.co page is same-site for the cookie, so writes also check Origin and need a JSON body. */
function crossSite(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin && origin !== process.env.FORGE_ORIGIN) return true;
  return !(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json");
}

export async function GET(req: NextRequest) {
  const session = getSession(req);
  if (!session) return fail("Sign in to connect Pangram.", 401);
  try {
    const login = await readPangram(session.workspaceId);
    if (login?.failed) return json({ success: true, data: { connected: false, failed: true, email: maskEmail(login.email), error: SIGNIN_FAILED } });
    return json({ success: true, data: login ? { connected: true, email: maskEmail(login.email) } : { connected: false } });
  } catch (err) {
    console.error("api/pangram GET failed", err instanceof Error ? err.name : "unknown");
    return fail("Couldn't read your Pangram connection. Try again.", 500);
  }
}

export async function POST(req: NextRequest) {
  const session = getSession(req);
  if (!session) return fail("Sign in to connect Pangram.", 401);
  if (crossSite(req)) return fail("Not allowed.", 403);
  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fail("A JSON object is required.");
    body = parsed as Record<string, unknown>;
  } catch {
    return fail("Invalid JSON");
  }
  const ws = session.workspaceId;
  try {
    if (body.action === "disconnect") {
      await deletePangram(ws);
      return json({ success: true, data: { connected: false } });
    }
    if (body.action === "connect") {
      const email = cleanEmail(body.email);
      const password = typeof body.password === "string" ? body.password : "";
      if (!email) return fail("Enter the email you use for Pangram.");
      if (!password || password.length > 256) return fail("Enter your Pangram password.");
      if (!(await allow(`pangram-connect:${session.sub}`, 5, 60 * 60 * 1000))) return fail("Too many tries. Try again in an hour.", 429);
      let pg;
      try {
        pg = await signIn(email, password);
      } catch (err) {
        if (err instanceof PangramError && err.kind === "login") {
          return fail("Pangram didn't accept that email and password. If you sign in to Pangram with Google or Apple, set a password there first.");
        }
        if (err instanceof PangramError) return fail("Pangram isn't answering right now. Try again later.", 502);
        throw err;
      }
      await savePangram(ws, { email, password, session: pg });
      return json({ success: true, data: { connected: true, email: maskEmail(email) } });
    }
    return fail("Unknown action.");
  } catch (err) {
    console.error("api/pangram POST failed", err instanceof Error ? err.name : "unknown");
    return fail("That didn't save. Try again.", 500);
  }
}
