import { NextResponse, type NextRequest } from "next/server";
import { APP_GRANT_HEADER, verifyAccess } from "@/lib/oauth";
import { SESSION_COOKIE, clearSessionCookie, getAccount, readSession, sessionAlive, signSession } from "@/lib/session";
import { VIEW_COOKIE, VIEW_HEADER, VIEW_MARKER_COOKIE, viewAccess, viewTarget } from "@/lib/view-as";

/** Forge moved from forge.n3el.dev to forge.xanom.co. Old links keep working as plain redirects. */
const OLD_HOSTS = new Set(["forge.n3el.dev"]);
const NEW_ORIGIN = "https://forge.xanom.co";

/** Routes with their own bearer authentication (or none to borrow) that the iPhone app never calls. */
const APP_EXEMPT = /^\/api\/(cron|cli|service)(\/|$)|^\/api\/xanom\/summary\/?$/;

/**
 * Paths that act as the signed-in account. A browser session there must still belong to a live account.
 * Signing out is exempt: it only clears cookies, and a failed account lookup must never block it.
 */
const LIVE_SESSION_PATHS = /^\/(api|mcp|oauth|parent)(\/|$)/;
const SIGN_OUT_PATH = /^\/api\/xanom\/logout\/?$/;

export async function proxy(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase();
  if (OLD_HOSTS.has(host)) return oldHost(req);
  const path = req.nextUrl.pathname;
  const isApp = req.headers.get("x-forge-app") === "ios" && path.startsWith("/api/") && !APP_EXEMPT.test(path);
  // A signed cookie stays valid for 180 days. After the account is deleted (or its workspace changed hands), any
  // browser still holding one is signed out here, before a route can read or recreate anything for it.
  const raw = req.cookies.get(SESSION_COOKIE)?.value;
  const signed = raw && !isApp && LIVE_SESSION_PATHS.test(path) && !SIGN_OUT_PATH.test(path) ? readSession(raw) : null;
  if (signed) {
    try {
      if (!(await sessionAlive(signed))) return endedSession(req);
    } catch (err) {
      console.error("session check failed", err instanceof Error ? err.name : "unknown");
      return fail(503, "Forge couldn't check your sign-in. Try again.");
    }
  }
  // Signed-in visitors skip the landing page and go straight to their workspace ("/?home" still shows it).
  if (path === "/" && req.method === "GET" && !req.nextUrl.searchParams.has("home") && readSession(req.cookies.get(SESSION_COOKIE)?.value)) {
    return NextResponse.redirect(new URL("/hub/index.html", req.url), 307);
  }
  if (req.cookies.has(VIEW_COOKIE) && path.startsWith("/api/") && !req.headers.has("x-forge-app")) {
    const target = viewTarget(req.cookies.get(VIEW_COOKIE)?.value, readSession(req.cookies.get(SESSION_COOKIE)?.value));
    if (target) return viewRequest(req, target);
    // Expired, tampered with, or access withdrawn: never quietly answer a viewing page as someone else.
    if (viewAccess(req.method, path) !== "own") return endView();
  }
  if (isApp) return appRequest(req);
  if (req.headers.has(APP_GRANT_HEADER) || req.headers.has(VIEW_HEADER)) {
    const headers = new Headers(req.headers);
    headers.delete(APP_GRANT_HEADER);
    headers.delete(VIEW_HEADER);
    return NextResponse.next({ request: { headers } });
  }
  return NextResponse.next();
}

function oldHost(req: NextRequest) {
  // The workspace cookie stays behind: carrying it over would let a link plant someone else's workspace.
  return NextResponse.redirect(new URL(`${req.nextUrl.pathname}${req.nextUrl.search}`, NEW_ORIGIN), 308);
}

const fail = (status: number, error: string) =>
  Response.json({ success: false, error }, { status, headers: { "cache-control": "no-store" } });

/**
 * The session's account is gone. A read goes on as signed out: without the dead session or a view of someone.
 * A write is refused (401), so it can't land in a fresh anonymous workspace. Either way the browser forgets both.
 */
function endedSession(req: NextRequest) {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return forgetSession(req, fail(401, "Your session ended. Sign in again."));
  }
  const headers = new Headers(req.headers);
  headers.delete(APP_GRANT_HEADER);
  headers.delete(VIEW_HEADER);
  const dropped = new Set([SESSION_COOKIE, VIEW_COOKIE, VIEW_MARKER_COOKIE]);
  const kept = (req.headers.get("cookie") ?? "").split(";").map((c) => c.trim()).filter((c) => c && !dropped.has(c.split("=")[0]!));
  if (kept.length) headers.set("cookie", kept.join("; "));
  else headers.delete("cookie");
  return forgetSession(req, NextResponse.next({ request: { headers } }));
}

function forgetSession<R extends Response>(req: NextRequest, res: R): R {
  res.headers.append("set-cookie", clearSessionCookie());
  for (const name of [VIEW_COOKIE, VIEW_MARKER_COOKIE]) if (req.cookies.has(name)) res.headers.append("set-cookie", `${name}=; Path=/; Max-Age=0; SameSite=Lax`);
  return res;
}

function endView() {
  const res = fail(403, "That view has ended. Reload the page.");
  for (const name of [VIEW_COOKIE, VIEW_MARKER_COOKIE]) res.headers.append("set-cookie", `${name}=; Path=/; Max-Age=0; SameSite=Lax`);
  return res;
}

/** A viewer looking at a student (lib/view-as.ts): listed reads are answered as that account, the rest refused. */
async function viewRequest(req: NextRequest, target: string) {
  const access = viewAccess(req.method, req.nextUrl.pathname);
  const headers = new Headers(req.headers);
  headers.delete(APP_GRANT_HEADER);
  if (access === "own") return NextResponse.next({ request: { headers } });
  if (access === "refused") return fail(403, "You're viewing read-only. Exit to make changes.");
  try {
    const account = await getAccount(target);
    if (!account) return fail(404, "That account no longer exists. Exit view mode.");
    const session = signSession({ sub: account.sub, workspaceId: account.workspaceId, email: account.email, name: account.name });
    headers.delete("authorization");
    // Only the student's session travels on: none of the viewer's own cookies.
    headers.set("cookie", `${SESSION_COOKIE}=${session}`);
    headers.set(VIEW_HEADER, "1");
    return NextResponse.next({ request: { headers } });
  } catch (err) {
    console.error("view-as check failed", err instanceof Error ? err.name : "unknown");
    return fail(503, "Forge couldn't open that account. Try again.");
  }
}

/**
 * The iPhone app signs in through Forge's OAuth server and sends its access token. Here it becomes an
 * ordinary signed session cookie on the forwarded request, so every /api route works unchanged.
 */
async function appRequest(req: NextRequest) {
  let session: string;
  let grantId: string;
  try {
    const auth = await verifyAccess(req.headers.get("authorization"));
    const account = auth ? await getAccount(auth.sub) : null;
    if (!auth || !account || account.workspaceId !== auth.workspaceId) return fail(401, "Please sign in again.");
    // Assistant and CLI tokens keep their narrower /mcp and /api/cli access; only the app's grant is a session.
    if (!auth.app) return fail(403, "This sign-in can't be used here.");
    grantId = auth.grantId;
    session = signSession({ sub: account.sub, workspaceId: account.workspaceId, email: account.email, name: account.name });
  } catch (err) {
    console.error("app sign-in check failed", err instanceof Error ? err.name : "unknown");
    return fail(503, "Forge couldn't check your sign-in. Try again.");
  }
  const headers = new Headers(req.headers);
  headers.delete("authorization");
  headers.set(APP_GRANT_HEADER, grantId);
  const kept = (req.headers.get("cookie") ?? "")
    .split(";")
    .map((c) => c.trim())
    .filter((c) => c && !/^(forge_session|cf_workspace)=/.test(c));
  headers.set("cookie", [...kept, `${SESSION_COOKIE}=${session}`].join("; "));
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: "/:path*" };
