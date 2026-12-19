import { NextRequest } from "next/server";
import { getSession } from "@/lib/workspace-cookie";
import { getWorkspace, needsOnboarding } from "@/lib/store";
import { studentsOf } from "@/lib/parents";
import { AccountDeleteError, deleteAccount } from "@/lib/account-delete";
import { clearSessionCookie } from "@/lib/session";
import { allow } from "@/lib/rate-limit";
import { WorkspaceDeletedError, isWorkspaceDeleted } from "@/lib/workspace-tombstone";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const s = getSession(req);
  // The hub opens the setup wizard by itself for a workspace that has nothing in it yet.
  let onboarding = false;
  // Parents: how many students they follow. `home` is true when the parent dashboard should open instead of
  // the hub: they follow someone and haven't started applications of their own. `counselor` is true when
  // any of them invited this account as their counselor (the dashboard then reads as a counselor's), `coach`
  // when any invited it as their writing coach.
  let students = 0;
  let counselor = false;
  let coach = false;
  // A deletion that stopped part way: the hub offers to finish it instead of loading the workspace.
  let deleting = false;
  if (s) {
    try {
      deleting = await isWorkspaceDeleted(s.workspaceId);
    } catch (error) {
      console.error("api/me: could not check for an unfinished deletion", error instanceof Error ? error.name : "unknown");
    }
  }
  if (s && !deleting) {
    try {
      const followed = await studentsOf(s.sub);
      students = followed.length;
      counselor = followed.some((f) => f.role === "counselor");
      coach = followed.some((f) => f.role === "coach");
    } catch (error) {
      console.error("api/me: could not read parent links", error instanceof Error ? error.name : "unknown");
    }
    try {
      onboarding = needsOnboarding(await getWorkspace(s.workspaceId));
    } catch (error) {
      // Sign-in state still answers; the hub loads the workspace itself and reports its own errors.
      if (error instanceof WorkspaceDeletedError) deleting = true;
      else console.error("api/me: could not read the workspace for the onboarding check", error);
    }
  }
  return Response.json(
    {
      signedIn: !!s,
      user: s ? { email: s.email, name: s.name } : null,
      needsOnboarding: onboarding,
      parent: { students, home: students > 0 && onboarding, counselor, ...(coach ? { coach } : {}) },
      ...(deleting ? { deleting } : {}),
    },
    { headers: { "cache-control": "no-store" } },
  );
}

/** Browser cookies that belong to this account: the session, the anonymous workspace, AI sign-ins, research binding. */
const ACCOUNT_COOKIES = [
  "cf_workspace", "codex_session", "codex_pkce", "grok_pkce",
  ...Array.from({ length: 6 }, (_, i) => `codex_session_${i}`),
  ...Array.from({ length: 4 }, (_, i) => `grok_session_${i}`),
];

const deleteReply = (body: { success: boolean; error: string | null }, status = 200, clear = false) => {
  const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
  if (clear) {
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    headers.append("set-cookie", clearSessionCookie());
    for (const name of ACCOUNT_COOKIES) headers.append("set-cookie", `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`);
    headers.append("set-cookie", `forge_research_bind=; Path=/api/ai/research-run; Max-Age=0; HttpOnly; SameSite=Lax${secure}`);
  }
  return new Response(JSON.stringify(body), { status, headers });
};

/**
 * Deletes the signed-in Forge account and all its Forge data (lib/account-delete.ts), then signs this browser out.
 * The account comes only from the session. The body is {"confirm":"DELETE","expect":{email,draftStorageKey}}, sent
 * as JSON from Forge's own origin, so a sibling *.xanom.co page or a stray request can't trigger it; `expect` is
 * what the asking page shows, and a mismatch with the session (a tab left open on another account) gets a 409.
 */
export async function DELETE(req: NextRequest) {
  const s = getSession(req);
  if (!s) return deleteReply({ success: false, error: "Sign in to delete your account." }, 401);
  const origin = req.headers.get("origin");
  const json = (req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json");
  if ((origin && origin !== req.nextUrl.origin && origin !== process.env.FORGE_ORIGIN) || !json) {
    return deleteReply({ success: false, error: "Not allowed." }, 403);
  }
  const body = (await req.json().catch(() => null)) as { confirm?: unknown; expect?: { email?: unknown; draftStorageKey?: unknown } } | null;
  if (body?.confirm !== "DELETE") return deleteReply({ success: false, error: "Type DELETE to confirm." }, 400);
  const email = body.expect?.email;
  const draftStorageKey = body.expect?.draftStorageKey;
  if (typeof email !== "string" || email.length > 320 || typeof draftStorageKey !== "string" || draftStorageKey.length > 200) {
    return deleteReply({ success: false, error: "Reload the page and try again." }, 400);
  }
  try {
    if (!(await allow(`account-delete:${s.sub}`, 5, 60 * 60 * 1000))) {
      return deleteReply({ success: false, error: "Too many tries. Try again in an hour." }, 429);
    }
    await deleteAccount({ sub: s.sub, workspaceId: s.workspaceId, email: s.email }, { email, draftStorageKey });
  } catch (error) {
    if (error instanceof AccountDeleteError) return deleteReply({ success: false, error: error.message }, 409);
    console.error("api/me: account deletion failed", error instanceof Error ? error.name : "unknown");
    return deleteReply({ success: false, error: "Couldn't finish deleting your account. Try again." }, 500);
  }
  return deleteReply({ success: true, error: null }, 200, true);
}
